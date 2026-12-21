/**
 * E2E da sugestão de layout por IA (#870, BR-CANV-006/008/012). O provedor do Gemini é SEMPRE mockado: nenhuma
 * chamada real. Roda o AppModule com Postgres e Redis do .env.
 *   npx jest --config ./test/jest-e2e.json --runInBand canvas-ai
 */
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import { createHash, randomUUID } from 'crypto';
import { mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import request from 'supertest';
import { applyBodyParsers } from '../src/config/canvas-body-parser';
import { sealToken } from '../src/modules/auth/utils/cookie-token-crypto';
import { CanvasAiProvider } from '../src/modules/canvas/canvas-ai.provider';
import { PlanAccessService } from '../src/modules/shared/plan-access/plan-access.service';
import { PrismaService } from '../src/modules/shared/prisma/prisma.service';
import { resetThrottle } from './helpers/reset-throttle';

const UPLOAD_DIR = mkdtempSync(join(tmpdir(), 'canvas-e2e-'));
const SECRET = 'e2e-canvas-upload-url-secret-32-chars-min';
process.env.NODE_ENV = 'test';
// O assignFreePlan deste spec monta conta no FREE: sem o teste grátis do cadastro (BR-PAY-022).
process.env.SIGNUP_TRIAL_DAYS = '0';
process.env.CANVAS_UPLOAD_DIR = UPLOAD_DIR;
process.env.CANVAS_UPLOAD_URL_SECRET = SECRET;
process.env.JWT_COOKIE_ENCRYPTION_KEY ||= 'e2e-cookie-encryption-key-with-32-chars-min';
process.env.DISCORD_INVITE_URL ||= 'https://discord.gg/e2e';
process.env.AI_COST_CEILING_CENTS ||= '1000';

const BASE = '/api/v1/canvas';
const providerMock = { generate: jest.fn() };
const LAYERS = [
  {
    type: 'text',
    x: 40,
    y: 820,
    width: 900,
    height: 120,
    text: '{{titulo}}',
    fontFamily: 'Inter',
    fontSize: 64,
    color: '#111111',
    align: 'left',
  },
  {
    type: 'price_badge',
    x: 740,
    y: 900,
    width: 300,
    height: 100,
    text: '{{preco}}',
    fontFamily: 'Montserrat',
    fontSize: 48,
    backgroundColor: '#E11D48',
    textColor: '#FFFFFF',
  },
];
const reply = (layers: unknown[] = LAYERS) => ({
  text: JSON.stringify({ layers }),
  complete: true,
});

describe('Canvas IA (e2e)', () => {
  jest.setTimeout(90_000);
  let app: INestApplication;
  let prisma: PrismaService;
  let planAccess: PlanAccessService;
  let jwt: JwtService;
  const userIds: string[] = [];
  const productIds: string[] = [];
  let categoryId: string;
  let freePlanId: string | null = null;
  // Seed real: o FREE tem 0 sugestões de IA por mês. O spec libera durante a execução e devolve o valor no fim.
  let seededFreeQuotas: { id: string; maxCanvasAiSuggestionsPerMonth: number | null }[] = [];

  beforeAll(async () => {
    await resetThrottle();
    const { AppModule } = await import('../src/app.module');
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(CanvasAiProvider)
      .useValue(providerMock)
      .compile();
    app = moduleRef.createNestApplication({ bodyParser: false });
    applyBodyParsers(app);
    app.use(cookieParser());
    app.setGlobalPrefix('api/v1', { exclude: ['docs'] });
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true }),
    );
    await app.init();
    prisma = app.get(PrismaService, { strict: false });
    planAccess = app.get(PlanAccessService, { strict: false });
    seededFreeQuotas = await prisma.plan.findMany({
      where: { tier: 'FREE', isActive: true },
      select: { id: true, maxCanvasAiSuggestionsPerMonth: true },
    });
    if (seededFreeQuotas.length === 0) {
      freePlanId = (
        await prisma.plan.create({
          data: { tier: 'FREE', billingCycle: 'MONTHLY', name: 'E2E canvas free', priceInCents: 0 },
        })
      ).id;
    } else {
      await prisma.plan.updateMany({
        where: { id: { in: seededFreeQuotas.map((p) => p.id) } },
        data: { maxCanvasAiSuggestionsPerMonth: null },
      });
    }
    jwt = new JwtService({ secret: process.env.JWT_SECRET });
    categoryId = (await prisma.category.create({ data: { name: `E2E modelos ${randomUUID()}` } }))
      .id;
  });

  afterAll(async () => {
    if (prisma) {
      await prisma.user.deleteMany({ where: { id: { in: userIds } } });
      await prisma.product.deleteMany({ where: { id: { in: productIds } } });
      await prisma.category.deleteMany({ where: { id: categoryId } });
      if (freePlanId) await prisma.plan.deleteMany({ where: { id: freePlanId } });
      for (const plan of seededFreeQuotas) {
        await prisma.plan.update({
          where: { id: plan.id },
          data: { maxCanvasAiSuggestionsPerMonth: plan.maxCanvasAiSuggestionsPerMonth },
        });
      }
    }
    await app?.close();
    rmSync(UPLOAD_DIR, { recursive: true, force: true });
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

  async function createProduct(status: 'APPROVED' | 'PENDING' = 'APPROVED') {
    const product = await prisma.product.create({
      data: { name: 'Fone Bluetooth E2E', description: 'e2e', categoryId, status, price: 99.9 },
    });
    productIds.push(product.id);
    return product.id;
  }

  const http = () => request(app.getHttpServer());
  // Cota própria do canvas (BR-CANV-012): uma linha por sugestão bem-sucedida, separada da IA de texto.
  const rows = (userId: string) => prisma.canvasAiSuggestionUsage.count({ where: { userId } });
  const textAiRows = (userId: string) => prisma.aiGeneration.count({ where: { userId } });
  /** Muda a cota do plano do usuário só durante `fn` e restaura (o plano FREE do e2e é compartilhado). */
  async function withQuota<T>(
    userId: string,
    limit: number | null,
    fn: () => Promise<T>,
  ): Promise<T> {
    const sub = await prisma.subscription.findFirstOrThrow({
      where: { userId },
      select: { planId: true },
    });
    const plan = await prisma.plan.findUniqueOrThrow({
      where: { id: sub.planId },
      select: { maxCanvasAiSuggestionsPerMonth: true },
    });
    await prisma.plan.update({
      where: { id: sub.planId },
      data: { maxCanvasAiSuggestionsPerMonth: limit },
    });
    try {
      return await fn();
    } finally {
      await prisma.plan.update({
        where: { id: sub.planId },
        data: { maxCanvasAiSuggestionsPerMonth: plan.maxCanvasAiSuggestionsPerMonth },
      });
    }
  }
  beforeEach(() => providerMock.generate.mockReset());

  it('sugere variações válidas, consome UMA sugestão da cota própria do canvas e a arte sugerida pode ser salva', async () => {
    const a = await createUser('a');
    const productId = await createProduct();
    providerMock.generate.mockResolvedValue(reply());
    const res = await http()
      .post(`${BASE}/ai/suggest`)
      .set('Cookie', a.cookie)
      .send({ productId, format: 'stories', variations: 2 })
      .expect(201);
    expect(res.body.variations).toHaveLength(2);
    const doc = res.body.variations[0].document;
    expect(doc).toMatchObject({ version: 1, format: 'stories', width: 1080, height: 1920 });
    expect(doc.layers.map((l: { type: string }) => l.type)).toEqual(['text', 'price_badge']);
    expect(doc.layers.every((l: { aiGenerated: boolean }) => l.aiGenerated === true)).toBe(true);
    expect(await rows(a.id)).toBe(1);
    expect(await textAiRows(a.id)).toBe(0);
    // Nada foi gravado pela sugestão; o usuário salva pela API de artes e o contrato aceita o documento da IA.
    expect(await prisma.canvasDesign.count({ where: { userId: a.id } })).toBe(0);
    await http()
      .post(`${BASE}/designs`)
      .set('Cookie', a.cookie)
      .send({ name: 'Sugestão', document: doc })
      .expect(201);
  });

  it('IA tenta imagem, url e preço escrito: 400 depois de 2 tentativas, cota NÃO consumida, nada devolvido', async () => {
    const a = await createUser('a');
    const productId = await createProduct();
    providerMock.generate
      .mockResolvedValueOnce(reply([{ type: 'image', x: 0, y: 0, width: 9, height: 9 }]))
      .mockResolvedValueOnce(reply([{ ...LAYERS[0], text: 'Só R$ 1,00 em https://evil.example' }]));
    const res = await http()
      .post(`${BASE}/ai/suggest`)
      .set('Cookie', a.cookie)
      .send({ productId, format: 'feed', variations: 1 })
      .expect(400);
    expect(res.body.message).toMatch(/nenhuma variação válida/);
    expect(providerMock.generate).toHaveBeenCalledTimes(2);
    expect(await rows(a.id)).toBe(0);
  });

  it('produto pendente: 404; corpo inválido: 400; o provedor nem é chamado', async () => {
    const a = await createUser('a');
    const pending = await createProduct('PENDING');
    await http()
      .post(`${BASE}/ai/suggest`)
      .set('Cookie', a.cookie)
      .send({ productId: pending, format: 'feed' })
      .expect(404);
    const ok = await createProduct();
    await http()
      .post(`${BASE}/ai/suggest`)
      .set('Cookie', a.cookie)
      .send({ productId: ok, format: 'feed', variations: 4 })
      .expect(400);
    await http()
      .post(`${BASE}/ai/suggest`)
      .set('Cookie', a.cookie)
      .send({ productId: ok, format: 'tiktok' })
      .expect(400);
    expect(providerMock.generate).not.toHaveBeenCalled();
    expect(await rows(a.id)).toBe(0);
  });

  it('cota mensal esgotada: 403 CANVAS_AI_QUOTA, sem chamar o provedor; 0 recusa; nulo é ilimitado', async () => {
    await resetThrottle(); // a rota aceita 10 pedidos por minuto por IP e este arquivo já fez vários
    const a = await createUser('a');
    const productId = await createProduct();
    providerMock.generate.mockResolvedValue(reply());
    const suggest = () =>
      http()
        .post(`${BASE}/ai/suggest`)
        .set('Cookie', a.cookie)
        .send({ productId, format: 'feed', variations: 1 });

    await withQuota(a.id, 0, async () => {
      const res = await suggest().expect(403);
      expect(res.body.code).toBe('CANVAS_AI_QUOTA');
    });
    expect(providerMock.generate).not.toHaveBeenCalled();

    await withQuota(a.id, 1, async () => {
      await suggest().expect(201);
      const res = await suggest().expect(403);
      expect(res.body.code).toBe('CANVAS_AI_QUOTA');
    });
    expect(providerMock.generate).toHaveBeenCalledTimes(1);
    expect(await rows(a.id)).toBe(1);

    await withQuota(a.id, null, async () => {
      await suggest().expect(201);
    });
    expect(await rows(a.id)).toBe(2);
  });

  it('corrida: com uma vaga restante, dois pedidos simultâneos geram exatamente 1 sugestão e 1 resposta 403', async () => {
    await resetThrottle();
    const a = await createUser('a');
    const productId = await createProduct();
    providerMock.generate.mockResolvedValue(reply());
    await withQuota(a.id, 1, async () => {
      const send = () =>
        http()
          .post(`${BASE}/ai/suggest`)
          .set('Cookie', a.cookie)
          .send({ productId, format: 'feed', variations: 1 });
      const [r1, r2] = await Promise.all([send(), send()]);
      expect([r1.status, r2.status].sort()).toEqual([201, 403]);
    });
    expect(await rows(a.id)).toBe(1);
    expect(providerMock.generate).toHaveBeenCalledTimes(1);
  });

  it('sem login: 401', async () => {
    await http().post(`${BASE}/ai/suggest`).send({}).expect(401);
  });
});
