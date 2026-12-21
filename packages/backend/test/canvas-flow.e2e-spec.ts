/**
 * #876: fluxo completo do canvas de ponta a ponta e isolamento entre usuários (BR-CANV-004/005/009/011/014).
 * Upload → arte → editar → duplicar → modelo → usar com dado do produto → sugestão da IA (provedor SEMPRE mockado) →
 * salvar a sugestão → exportar (#872) → apagar. Depois o usuário B tenta tudo isso sobre os recursos do A e só recebe 404.
 * Roda o AppModule com Postgres e Redis do .env.
 *   npx jest --config ./test/jest-e2e.json --runInBand canvas-flow
 */
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import { createHash, randomUUID } from 'crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'fs';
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

function pngBuffer(w: number, h: number): Buffer {
  const chunk = (type: string, data: Buffer): Buffer => {
    const b = Buffer.alloc(12 + data.length);
    b.writeUInt32BE(data.length, 0);
    b.write(type, 4, 'ascii');
    data.copy(b, 8);
    return b;
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', Buffer.from([1, 2, 3])),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

describe('Canvas fluxo completo e isolamento (e2e)', () => {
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
    categoryId = (await prisma.category.create({ data: { name: `E2E fluxo ${randomUUID()}` } })).id;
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

  /** Cria linha e arquivo direto (não gasta o throttle do POST). */
  async function seedUpload(userId: string): Promise<string> {
    const id = randomUUID();
    const key = `${id}.png`;
    const file = pngBuffer(10, 10);
    writeFileSync(join(UPLOAD_DIR, key), file);
    await prisma.canvasUpload.create({
      data: {
        id,
        userId,
        storageKey: key,
        mimeType: 'image/png',
        sizeBytes: file.length,
        width: 10,
        height: 10,
        rightsConfirmedAt: new Date(),
      },
    });
    return id;
  }

  async function createProduct() {
    const product = await prisma.product.create({
      data: {
        name: 'Fone Bluetooth E2E',
        description: 'e2e',
        categoryId,
        status: 'APPROVED',
        price: 99.9,
      },
    });
    productIds.push(product.id);
    return product.id;
  }

  const http = () => request(app.getHttpServer());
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
  const textsOf = (doc: { layers: Array<Record<string, unknown>> }) =>
    doc.layers.filter((l) => l.type === 'text' || l.type === 'price_badge').map((l) => l.text);

  it('fluxo do usuário A: upload, arte, edição, cópia, modelo, uso, IA, exclusão; e o usuário B só recebe 404', async () => {
    const a = await createUser('a');
    const b = await createUser('b');
    const uploadId = await seedUpload(a.id);
    const productId = await createProduct();
    const imageLayer = {
      id: 'foto',
      type: 'image',
      x: 0,
      y: 0,
      width: 1080,
      height: 700,
      rotation: 0,
      opacity: 1,
      zIndex: 0,
      aiGenerated: false,
      uploadId,
    };
    const doc = {
      version: 1,
      format: 'feed',
      width: 1080,
      height: 1080,
      layers: [
        imageLayer,
        ...LAYERS.map((l, i) => ({
          ...l,
          id: i ? 'preco' : 'titulo',
          rotation: 0,
          opacity: 1,
          zIndex: i + 1,
          aiGenerated: false,
        })),
      ],
    };

    // 1) arte com a imagem do próprio usuário
    const created = await http()
      .post(`${BASE}/designs`)
      .set('Cookie', a.cookie)
      .send({ name: 'Oferta', document: doc })
      .expect(201);
    const designId = created.body.id as string;
    expect(created.body).not.toHaveProperty('userId');
    await http().get(`${BASE}/designs/${designId}`).set('Cookie', a.cookie).expect(200);

    // 2) editar e duplicar
    await http()
      .patch(`${BASE}/designs/${designId}`)
      .set('Cookie', a.cookie)
      .send({ name: 'Oferta v2' })
      .expect(200);
    const copy = await http()
      .post(`${BASE}/designs/${designId}/duplicate`)
      .set('Cookie', a.cookie)
      .expect(201);
    expect(copy.body.name).toBe('Cópia de Oferta v2');

    // 3) modelo e uso com dado real do produto; modelo e arte originais ficam com as variáveis
    const tpl = await http()
      .post(`${BASE}/designs/${designId}/save-as-template`)
      .set('Cookie', a.cookie)
      .send({ name: 'Modelo' })
      .expect(201);
    const templateId = tpl.body.id as string;
    const used = await http()
      .post(`${BASE}/templates/${templateId}/use`)
      .set('Cookie', a.cookie)
      .send({ productId })
      .expect(201);
    expect(textsOf(used.body.document)).toEqual(['Fone Bluetooth E2E', 'R$ 99,90']);
    const tplList = await http().get(`${BASE}/templates`).set('Cookie', a.cookie).expect(200);
    expect(tplList.body.total).toBe(1);
    expect(textsOf(tplList.body.items[0].document)).toEqual(['{{titulo}}', '{{preco}}']);
    const designs = await http()
      .get(`${BASE}/designs?pageSize=50`)
      .set('Cookie', a.cookie)
      .expect(200);
    expect(designs.body.total).toBe(3); // original, cópia e a arte criada pelo modelo; o modelo não conta

    // 4) IA (mock) e salvar a sugestão pela API de artes
    providerMock.generate.mockResolvedValue({
      text: JSON.stringify({ layers: LAYERS }),
      complete: true,
    });
    const suggestion = await http()
      .post(`${BASE}/ai/suggest`)
      .set('Cookie', a.cookie)
      .send({ productId, format: 'feed', variations: 1 })
      .expect(201);
    const aiDoc = suggestion.body.variations[0].document;
    expect(aiDoc.layers.every((l: { aiGenerated: boolean }) => l.aiGenerated === true)).toBe(true);
    await http()
      .post(`${BASE}/designs`)
      .set('Cookie', a.cookie)
      .send({ name: 'Da IA', document: aiDoc })
      .expect(201);

    // 5) a imagem em uso não pode ser apagada
    await http().delete(`${BASE}/uploads/${uploadId}`).set('Cookie', a.cookie).expect(409);

    // 5b) exportação em PNG (#872): A pede e acompanha; a fila é o mock do @nestjs/bullmq, então fica "queued"
    const exp = await http()
      .post(`${BASE}/designs/${designId}/export`)
      .set('Cookie', a.cookie)
      .expect(202);
    const exportId = exp.body.id as string;
    const expGet = await http()
      .get(`${BASE}/exports/${exportId}`)
      .set('Cookie', a.cookie)
      .expect(200);
    expect(expGet.body).toEqual({ id: exportId, status: 'queued' });

    // 6) isolamento: B recebe 404 (nunca 403) em tudo que é do A e não cria nada
    await http().post(`${BASE}/designs/${designId}/export`).set('Cookie', b.cookie).expect(404);
    await http().get(`${BASE}/exports/${exportId}`).set('Cookie', b.cookie).expect(404);
    const aDesigns = await prisma.canvasDesign.count({ where: { userId: a.id } });
    await http().get(`${BASE}/designs/${designId}`).set('Cookie', b.cookie).expect(404);
    await http()
      .patch(`${BASE}/designs/${designId}`)
      .set('Cookie', b.cookie)
      .send({ name: 'invasão' })
      .expect(404);
    await http().post(`${BASE}/designs/${designId}/duplicate`).set('Cookie', b.cookie).expect(404);
    await http().delete(`${BASE}/designs/${designId}`).set('Cookie', b.cookie).expect(404);
    await http()
      .post(`${BASE}/designs/${designId}/save-as-template`)
      .set('Cookie', b.cookie)
      .send({})
      .expect(404);
    await http()
      .post(`${BASE}/templates/${templateId}/use`)
      .set('Cookie', b.cookie)
      .send({ productId })
      .expect(404);
    await http().delete(`${BASE}/templates/${templateId}`).set('Cookie', b.cookie).expect(404);
    await http().get(`${BASE}/uploads/${uploadId}/url`).set('Cookie', b.cookie).expect(404);
    await http().delete(`${BASE}/uploads/${uploadId}`).set('Cookie', b.cookie).expect(404);
    await http()
      .post(`${BASE}/designs`)
      .set('Cookie', b.cookie)
      .send({ name: 'roubo', document: doc })
      .expect(404);
    for (const path of ['designs', 'templates']) {
      const list = await http().get(`${BASE}/${path}`).set('Cookie', b.cookie).expect(200);
      expect(list.body.total).toBe(0);
    }
    expect(await prisma.canvasDesign.count({ where: { userId: b.id } })).toBe(0);
    expect(await prisma.canvasDesign.count({ where: { userId: a.id } })).toBe(aDesigns);
    expect(await prisma.canvasUpload.count({ where: { id: uploadId } })).toBe(1);
    expect(await prisma.canvasExport.count({ where: { userId: b.id } })).toBe(0);
  });

  it('sem login, todas as rotas autenticadas respondem 401', async () => {
    const id = '00000000-0000-4000-8000-000000000001';
    const routes: Array<[string, string]> = [
      ['get', `${BASE}/designs`],
      ['post', `${BASE}/designs`],
      ['get', `${BASE}/designs/${id}`],
      ['patch', `${BASE}/designs/${id}`],
      ['delete', `${BASE}/designs/${id}`],
      ['post', `${BASE}/designs/${id}/duplicate`],
      ['post', `${BASE}/designs/${id}/save-as-template`],
      ['get', `${BASE}/templates`],
      ['post', `${BASE}/templates/${id}/use`],
      ['delete', `${BASE}/templates/${id}`],
      ['post', `${BASE}/uploads`],
      ['get', `${BASE}/uploads/${id}/url`],
      ['delete', `${BASE}/uploads/${id}`],
      ['post', `${BASE}/ai/suggest`],
      ['post', `${BASE}/designs/${id}/export`],
      ['get', `${BASE}/exports/${id}`],
    ];
    for (const [method, path] of routes) {
      await (http() as unknown as Record<string, (p: string) => request.Test>)
        [method](path)
        .expect(401);
    }
  });
});
