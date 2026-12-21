/**
 * E2E da API de artes do canvas (#864): ownership (B = 404), limite do plano sob corrida (Postgres real, trava
 * advisory) e limite de corpo do parser só em /canvas/designs (rawBody das outras rotas intacto).
 *
 * Roda o app de verdade (AppModule) com o Postgres e o Redis do .env do backend (ex.: 127.0.0.1:5433 e :6379).
 * Cria usuários e um plano de teste próprios e remove tudo no fim. O throttler (Redis) limita criação a 10/min por
 * IP e sobrevive entre execuções: espere 1 minuto entre duas rodadas.
 *   npx jest --config ./test/jest-e2e.json --runInBand canvas
 */
import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import { createHash, randomUUID } from 'crypto';
import { readFileSync } from 'fs';
import { join } from 'path';
import request from 'supertest';
import { applyBodyParsers } from '../src/config/canvas-body-parser';
import { sealToken } from '../src/modules/auth/utils/cookie-token-crypto';
import { PlanAccessService } from '../src/modules/shared/plan-access/plan-access.service';
import { PrismaService } from '../src/modules/shared/prisma/prisma.service';
import { resetThrottle } from './helpers/reset-throttle';

process.env.NODE_ENV = 'test';
// O assignFreePlan deste spec monta conta no FREE: sem o teste grátis do cadastro (BR-PAY-022).
process.env.SIGNUP_TRIAL_DAYS = '0';
// O .env local pode não ter estas (a validação de env roda ao importar o AppModule): valores só de teste.
process.env.JWT_COOKIE_ENCRYPTION_KEY ||= 'e2e-cookie-encryption-key-with-32-chars-min';
process.env.DISCORD_INVITE_URL ||= 'https://discord.gg/e2e';
process.env.AI_COST_CEILING_CENTS ||= '1000';

const DOC_TEXT = readFileSync(join(__dirname, '../src/modules/canvas/fixtures/feed.json'), 'utf8');
const BASE = '/api/v1/canvas/designs';
const MISSING_ID = '00000000-0000-4000-8000-000000000999';

describe('Canvas designs (e2e)', () => {
  jest.setTimeout(90_000);

  let app: INestApplication;
  let prisma: PrismaService;
  let planAccess: PlanAccessService;
  let jwt: JwtService;
  const userIds: string[] = [];
  let limitedPlanId: string | null = null;
  let freePlanId: string | null = null;

  beforeAll(async () => {
    await resetThrottle();
    const { AppModule } = await import('../src/app.module');
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication({ bodyParser: false });
    applyBodyParsers(app);
    app.use(cookieParser());
    app.setGlobalPrefix('api/v1', { exclude: ['docs'] });
    const { ValidationPipe } = await import('@nestjs/common');
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true }),
    );
    await app.init();
    prisma = app.get(PrismaService, { strict: false });
    planAccess = app.get(PlanAccessService, { strict: false });
    // Banco sem seed: cria um FREE de teste (sem limite de artes) e remove no fim.
    const hasFree = await prisma.plan.findFirst({ where: { tier: 'FREE', isActive: true } });
    if (!hasFree) {
      const created = await prisma.plan.create({
        data: { tier: 'FREE', billingCycle: 'MONTHLY', name: 'E2E canvas free', priceInCents: 0 },
      });
      freePlanId = created.id;
    }
    jwt = new JwtService({ secret: process.env.JWT_SECRET });
  });

  afterAll(async () => {
    if (prisma) {
      await prisma.user.deleteMany({ where: { id: { in: userIds } } });
      const planIds = [limitedPlanId, freePlanId].filter((id): id is string => id !== null);
      await prisma.plan.deleteMany({ where: { id: { in: planIds } } });
    }
    await app?.close();
  });

  async function createUser(label: string) {
    const user = await prisma.user.create({
      data: {
        name: `E2E ${label}`,
        email: `${label}-${randomUUID()}@e2e.local`,
        emailVerifiedAt: new Date(),
      },
    });
    userIds.push(user.id);
    const token = jwt.sign(
      { sub: user.id, email: user.email, role: 'USER', name: user.name },
      { expiresIn: '1h' },
    );
    await prisma.session.create({
      data: {
        userId: user.id,
        token: createHash('sha256').update(token).digest('hex'),
        expiresAt: new Date(Date.now() + 3_600_000),
      },
    });
    await planAccess.assignFreePlan(user.id);
    return {
      id: user.id,
      cookie: `access_token=${sealToken(token, process.env.JWT_COOKIE_ENCRYPTION_KEY)}`,
    };
  }

  /** O feed.json cita dois uploads: cria-os para o usuário (a posse do uploadId é checada, BR-CANV-004). */
  async function docOf(userId: string): Promise<Record<string, unknown>> {
    const doc = JSON.parse(DOC_TEXT) as { layers: Array<{ uploadId?: string }> };
    for (const layer of doc.layers) {
      if (!layer.uploadId) continue;
      const id = randomUUID();
      await prisma.canvasUpload.create({
        data: {
          id,
          userId,
          storageKey: `${id}.png`,
          mimeType: 'image/png',
          sizeBytes: 1,
          width: 1,
          height: 1,
          rightsConfirmedAt: new Date(),
        },
      });
      layer.uploadId = id;
    }
    return doc as unknown as Record<string, unknown>;
  }

  const http = () => request(app.getHttpServer());

  describe('ownership', () => {
    it('B recebe 404 "Arte não encontrada" ao ler, atualizar, duplicar e apagar a arte de A', async () => {
      const a = await createUser('a');
      const b = await createUser('b');
      const created = await http()
        .post(BASE)
        .set('Cookie', a.cookie)
        .send({ name: 'Arte de A', document: await docOf(a.id) });
      expect(created.status).toBe(201);
      expect(created.body).not.toHaveProperty('userId');
      expect(created.body).not.toHaveProperty('isTemplate');
      expect(created.body).not.toHaveProperty('thumbnailKey');
      const id = created.body.id as string;

      const calls = [
        http().get(`${BASE}/${id}`),
        http().patch(`${BASE}/${id}`).send({ name: 'invadida' }),
        http().post(`${BASE}/${id}/duplicate`),
        http().delete(`${BASE}/${id}`),
      ];
      for (const call of calls) {
        const res = await call.set('Cookie', b.cookie);
        expect(res.status).toBe(404);
        expect(res.body.message).toBe('Arte não encontrada');
      }

      const own = await http().get(`${BASE}/${id}`).set('Cookie', a.cookie);
      expect(own.status).toBe(200);
      expect(own.body.name).toBe('Arte de A');
      const listB = await http().get(BASE).set('Cookie', b.cookie);
      expect(listB.body).toMatchObject({ items: [], total: 0 });
    });

    it('id inexistente = 404 e id que não é UUID = 400', async () => {
      const a = await createUser('a2');
      expect((await http().get(`${BASE}/${MISSING_ID}`).set('Cookie', a.cookie)).status).toBe(404);
      expect((await http().get(`${BASE}/nao-e-uuid`).set('Cookie', a.cookie)).status).toBe(400);
    });
  });

  describe('limite do plano', () => {
    it('com 1 vaga, duas criações simultâneas dão 1x201 e 1x403 CANVAS_PLAN_LIMIT', async () => {
      const used = await prisma.plan.findMany({ select: { tier: true, billingCycle: true } });
      const tiers = [
        'GRUPOS_START',
        'GRUPOS_PLUS',
        'GRUPOS_PRO',
        'ENTERPRISE',
        'BUSINESS',
      ] as const;
      const cycles = ['MONTHLY', 'YEARLY'] as const;
      const free = tiers
        .flatMap((tier) => cycles.map((billingCycle) => ({ tier, billingCycle })))
        .find((c) => !used.some((u) => u.tier === c.tier && u.billingCycle === c.billingCycle));
      if (!free) throw new Error('Sem combinação tier/ciclo livre para o plano de teste');
      const plan = await prisma.plan.create({
        data: {
          ...free,
          name: `E2E canvas ${randomUUID()}`,
          priceInCents: 100,
          isActive: false,
          maxCanvasDesigns: 1,
        },
      });
      limitedPlanId = plan.id;
      const c = await createUser('c');
      await prisma.subscription.update({ where: { userId: c.id }, data: { planId: plan.id } });

      const doc = await docOf(c.id);
      const send = () =>
        http().post(BASE).set('Cookie', c.cookie).send({ name: 'corrida', document: doc });
      const results = await Promise.all([send(), send()]);
      const statuses = results.map((r) => r.status).sort();
      expect(statuses).toEqual([201, 403]);
      const denied = results.find((r) => r.status === 403)!;
      expect(denied.body.code).toBe('CANVAS_PLAN_LIMIT');
      expect(await prisma.canvasDesign.count({ where: { userId: c.id } })).toBe(1);
    });
  });

  describe('limite de corpo', () => {
    it('corpo de ~200 KB em /canvas/designs = 201 e o mesmo corpo em outra rota JSON = 413', async () => {
      const a = await createUser('big');
      // Espaços entre tokens são JSON válido: o corpo passa de 100 KB e o documento continua o mesmo.
      const padding = ' '.repeat(200 * 1024);
      const body = `{"name":"Grande",${padding}"document":${JSON.stringify(await docOf(a.id))}}`;
      expect(Buffer.byteLength(body)).toBeGreaterThan(200 * 1024);

      const ok = await http()
        .post(BASE)
        .set('Cookie', a.cookie)
        .set('Content-Type', 'application/json')
        .send(body);
      expect(ok.status).toBe(201);

      const other = await http()
        .post('/api/v1/auth/login')
        .set('Content-Type', 'application/json')
        .send(body);
      expect(other.status).toBe(413);
    });
  });
});
