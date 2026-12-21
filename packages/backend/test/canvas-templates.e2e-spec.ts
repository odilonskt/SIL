/**
 * E2E dos modelos do canvas (#874, BR-CANV-005/009/014): salvar como modelo, listar e usar com dados reais do produto.
 * Roda o AppModule com Postgres e Redis do .env. O throttler (Redis) limita escrita a 10/min por IP e sobrevive
 * entre execuções: espere 1 minuto entre duas rodadas.
 *   npx jest --config ./test/jest-e2e.json --runInBand canvas-templates
 */
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import { createHash, randomUUID } from 'crypto';
import { mkdtempSync, rmSync } from 'fs';
import { readFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import request from 'supertest';
import { applyBodyParsers } from '../src/config/canvas-body-parser';
import { sealToken } from '../src/modules/auth/utils/cookie-token-crypto';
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
const FEED = JSON.parse(
  readFileSync(join(__dirname, '../src/modules/canvas/fixtures/feed.json'), 'utf8'),
) as { layers: Array<Record<string, unknown>> };

/** Documento do fixture com variáveis no texto e no selo. */
const TEMPLATE_DOC = {
  ...FEED,
  // Sem camadas de imagem/logo: o uploadId do fixture não é de um usuário deste teste (BR-CANV-004 daria 404).
  layers: FEED.layers
    .filter((l) => l.type === 'text' || l.type === 'price_badge')
    .map((l) =>
      l.type === 'text'
        ? { ...l, text: '{{titulo}}' }
        : l.type === 'price_badge'
          ? { ...l, text: '{{preco}}' }
          : l,
    ),
};
// JSON puro (any) para o campo Json do Prisma.
const DOC = JSON.parse(JSON.stringify(TEMPLATE_DOC));
const textsOf = (doc: { layers: Array<Record<string, unknown>> }) =>
  doc.layers.filter((l) => l.type === 'text' || l.type === 'price_badge').map((l) => l.text);

describe('Canvas modelos (e2e)', () => {
  jest.setTimeout(90_000);
  let app: INestApplication;
  let prisma: PrismaService;
  let planAccess: PlanAccessService;
  let jwt: JwtService;
  const userIds: string[] = [];
  const productIds: string[] = [];
  let categoryId: string;
  let freePlanId: string | null = null;

  beforeAll(async () => {
    await resetThrottle();
    const { AppModule } = await import('../src/app.module');
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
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
    if (!(await prisma.plan.findFirst({ where: { tier: 'FREE', isActive: true } }))) {
      freePlanId = (
        await prisma.plan.create({
          data: { tier: 'FREE', billingCycle: 'MONTHLY', name: 'E2E canvas free', priceInCents: 0 },
        })
      ).id;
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

  async function createProduct(
    over: { price?: number | null; status?: 'APPROVED' | 'PENDING' } = {},
  ) {
    const product = await prisma.product.create({
      data: {
        name: 'Fone Bluetooth E2E',
        description: 'e2e',
        categoryId,
        status: over.status ?? 'APPROVED',
        price: over.price === undefined ? 99.9 : over.price,
      },
    });
    productIds.push(product.id);
    return product.id;
  }

  const http = () => request(app.getHttpServer());

  it('salva uma arte como modelo, lista e usa com dados reais; o modelo e a arte original não mudam', async () => {
    const a = await createUser('a');
    const created = await http()
      .post(`${BASE}/designs`)
      .set('Cookie', a.cookie)
      .send({ name: 'Oferta', document: DOC })
      .expect(201);
    const designId = created.body.id as string;

    const saved = await http()
      .post(`${BASE}/designs/${designId}/save-as-template`)
      .set('Cookie', a.cookie)
      .send({ name: 'Modelo de oferta' })
      .expect(201);
    expect(saved.body).toMatchObject({ name: 'Modelo de oferta', isTemplate: true });
    expect(saved.body.id).not.toBe(designId);
    expect(saved.body).not.toHaveProperty('userId');

    // O modelo não aparece na lista de artes (e não gasta vaga); a lista de modelos leva o documento.
    const designs = await http().get(`${BASE}/designs`).set('Cookie', a.cookie).expect(200);
    expect(designs.body.items.map((i: { id: string }) => i.id)).toEqual([designId]);
    const list = await http()
      .get(`${BASE}/templates?format=feed`)
      .set('Cookie', a.cookie)
      .expect(200);
    expect(list.body).toMatchObject({ total: 1, page: 1, pageSize: 12 });
    expect(list.body.items[0].id).toBe(saved.body.id);
    expect(textsOf(list.body.items[0].document)).toEqual(['{{titulo}}', '{{preco}}']);
    await http()
      .get(`${BASE}/templates?format=stories`)
      .set('Cookie', a.cookie)
      .expect(200)
      .expect((r) => {
        expect(r.body.total).toBe(0);
      });
    await http().get(`${BASE}/templates?format=tiktok`).set('Cookie', a.cookie).expect(400);

    const productId = await createProduct();
    const used = await http()
      .post(`${BASE}/templates/${saved.body.id}/use`)
      .set('Cookie', a.cookie)
      .send({ productId })
      .expect(201);
    expect(textsOf(used.body.document)).toEqual(['Fone Bluetooth E2E', 'R$ 99,90']);
    expect(used.body.id).not.toBe(saved.body.id);

    // BR-CANV-005: o modelo continua com as variáveis; a arte original também.
    const after = await http().get(`${BASE}/templates`).set('Cookie', a.cookie).expect(200);
    expect(textsOf(after.body.items[0].document)).toEqual(['{{titulo}}', '{{preco}}']);
    const original = await http()
      .get(`${BASE}/designs/${designId}`)
      .set('Cookie', a.cookie)
      .expect(200);
    expect(textsOf(original.body.document)).toEqual(['{{titulo}}', '{{preco}}']);
  });

  it('produto sem preço: 400 CANVAS_TEMPLATE_VARIABLE_MISSING e nenhuma arte nova; produto pendente: 404', async () => {
    const a = await createUser('a');
    const design = await prisma.canvasDesign.create({
      data: { userId: a.id, name: 'M', format: 'feed', document: DOC, isTemplate: true },
    });
    const semPreco = await createProduct({ price: null });
    const res = await http()
      .post(`${BASE}/templates/${design.id}/use`)
      .set('Cookie', a.cookie)
      .send({ productId: semPreco })
      .expect(400);
    expect(res.body).toMatchObject({
      code: 'CANVAS_TEMPLATE_VARIABLE_MISSING',
      variables: ['preco'],
    });
    const pendente = await createProduct({ status: 'PENDING' });
    await http()
      .post(`${BASE}/templates/${design.id}/use`)
      .set('Cookie', a.cookie)
      .send({ productId: pendente })
      .expect(404);
    expect(await prisma.canvasDesign.count({ where: { userId: a.id, isTemplate: false } })).toBe(0);
  });

  it('isolamento (BR-CANV-009): usuário B recebe 404 no modelo e na arte do usuário A, e não vê o modelo na lista', async () => {
    const a = await createUser('a');
    const b = await createUser('b');
    const design = await prisma.canvasDesign.create({
      data: { userId: a.id, name: 'Arte A', format: 'feed', document: DOC },
    });
    const template = await prisma.canvasDesign.create({
      data: {
        userId: a.id,
        name: 'Modelo A',
        format: 'feed',
        document: DOC,
        isTemplate: true,
      },
    });
    const productId = await createProduct();
    await http()
      .post(`${BASE}/templates/${template.id}/use`)
      .set('Cookie', b.cookie)
      .send({ productId })
      .expect(404);
    await http()
      .post(`${BASE}/designs/${design.id}/save-as-template`)
      .set('Cookie', b.cookie)
      .send({})
      .expect(404);
    const list = await http().get(`${BASE}/templates`).set('Cookie', b.cookie).expect(200);
    expect(list.body.total).toBe(0);
    expect(await prisma.canvasDesign.count({ where: { userId: b.id } })).toBe(0);
  });

  it('uma arte comum não é modelo: usar o id de uma arte em /templates/:id/use dá 404', async () => {
    const a = await createUser('a');
    const design = await prisma.canvasDesign.create({
      data: { userId: a.id, name: 'Arte', format: 'feed', document: DOC },
    });
    await http()
      .post(`${BASE}/templates/${design.id}/use`)
      .set('Cookie', a.cookie)
      .send({ productId: await createProduct() })
      .expect(404);
  });

  it('apagar modelo: só o dono apaga (B e arte comum = 404) e a vaga do teto é liberada', async () => {
    const a = await createUser('a');
    const b = await createUser('b');
    const template = await prisma.canvasDesign.create({
      data: { userId: a.id, name: 'Modelo', format: 'feed', document: DOC, isTemplate: true },
    });
    const design = await prisma.canvasDesign.create({
      data: { userId: a.id, name: 'Arte', format: 'feed', document: DOC },
    });
    await http().delete(`${BASE}/templates/${template.id}`).set('Cookie', b.cookie).expect(404);
    await http().delete(`${BASE}/templates/${design.id}`).set('Cookie', a.cookie).expect(404);
    expect(await prisma.canvasDesign.count({ where: { userId: a.id } })).toBe(2);
    await http().delete(`${BASE}/templates/${template.id}`).set('Cookie', a.cookie).expect(204);
    await http().delete(`${BASE}/templates/${template.id}`).set('Cookie', a.cookie).expect(404);
    expect(await prisma.canvasDesign.count({ where: { userId: a.id, isTemplate: true } })).toBe(0);
  });
});
