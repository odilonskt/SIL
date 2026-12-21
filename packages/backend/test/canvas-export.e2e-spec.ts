/**
 * E2E da exportação em PNG (#872, BR-CANV-013): pedido, fila (simulada em processo: o e2e usa um mock de @nestjs/bullmq), processamento, link assinado e
 * expiração. O desenho é SEMPRE um renderizador falso (a biblioteca de imagem ainda não está instalada).
 *   npx jest --config ./test/jest-e2e.json --runInBand canvas-export
 */
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import { createHash, randomUUID } from 'crypto';
import { mkdtempSync, readdirSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import request from 'supertest';
import { applyBodyParsers } from '../src/config/canvas-body-parser';
import { sealToken } from '../src/modules/auth/utils/cookie-token-crypto';
import { CanvasExportQueueService } from '../src/modules/canvas/canvas-export-queue.service';
import { CanvasExportsService } from '../src/modules/canvas/canvas-exports.service';
import { CANVAS_RENDERER, CanvasRenderError } from '../src/modules/canvas/canvas-renderer';
import { NapiCanvasRenderer } from '../src/modules/canvas/napi-canvas-renderer';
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
const rendererMock = { render: jest.fn() };
const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.from('conteudo-do-png'),
]);
const DOC = {
  version: 1,
  format: 'feed',
  width: 1080,
  height: 1080,
  layers: [
    {
      id: 'titulo',
      type: 'text',
      x: 40,
      y: 820,
      width: 900,
      height: 120,
      rotation: 0,
      opacity: 1,
      zIndex: 0,
      aiGenerated: false,
      text: 'Oferta',
      fontFamily: 'Inter',
      fontSize: 64,
      color: '#111111',
      align: 'left',
    },
  ],
};

describe('Canvas exportação PNG (e2e)', () => {
  jest.setTimeout(90_000);
  let app: INestApplication;
  let prisma: PrismaService;
  let planAccess: PlanAccessService;
  let jwt: JwtService;
  const userIds: string[] = [];
  let freePlanId: string | null = null;

  beforeAll(async () => {
    await resetThrottle();
    const { AppModule } = await import('../src/app.module');
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(CANVAS_RENDERER)
      .useValue(rendererMock)
      // O e2e roda com @nestjs/bullmq trocado por um mock (test/__mocks__): sem fila nem worker de verdade. A fila de
      // teste executa o mesmo `process()` que o worker executaria, fora da requisição, como a fila real faria.
      .overrideProvider(CanvasExportQueueService)
      .useValue({
        enqueue: (exportId: string) => {
          setImmediate(() => void app.get(CanvasExportsService).process(exportId));
          return Promise.resolve();
        },
      })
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
    if (!(await prisma.plan.findFirst({ where: { tier: 'FREE', isActive: true } }))) {
      freePlanId = (
        await prisma.plan.create({
          data: { tier: 'FREE', billingCycle: 'MONTHLY', name: 'E2E canvas free', priceInCents: 0 },
        })
      ).id;
    }
    jwt = new JwtService({ secret: process.env.JWT_SECRET });
  });

  afterAll(async () => {
    if (prisma) {
      await prisma.user.deleteMany({ where: { id: { in: userIds } } });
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

  const http = () => request(app.getHttpServer());
  const designFor = (userId: string) =>
    prisma.canvasDesign.create({ data: { userId, name: 'Arte', format: 'feed', document: DOC } });
  const local = (url: string) => url.replace(/^https?:\/\/[^/]+/, '');

  async function waitFor(cookie: string, id: string, status: string) {
    for (let i = 0; i < 40; i++) {
      const res = await http().get(`${BASE}/exports/${id}`).set('Cookie', cookie).expect(200);
      if (res.body.status === status) return res.body;
      await new Promise((r) => setTimeout(r, 400));
    }
    throw new Error(`exportação não chegou a ${status}`);
  }

  beforeEach(() => rendererMock.render.mockReset());

  it('pede, a fila (simulada) processa, o PNG baixa pelo link assinado sem login, e depois de expirar some', async () => {
    const a = await createUser('a');
    const design = await designFor(a.id);
    rendererMock.render.mockResolvedValue(PNG);

    const queued = await http()
      .post(`${BASE}/designs/${design.id}/export`)
      .set('Cookie', a.cookie)
      .expect(202);
    expect(queued.body).toEqual({ id: expect.any(String), status: 'queued' });
    const id = queued.body.id as string;

    const done = await waitFor(a.cookie, id, 'done');
    expect(done.url).toContain(`/canvas/exports/${id}/file?expires=`);
    expect(new Date(done.expiresAt).getTime()).toBeGreaterThan(Date.now());
    const call = rendererMock.render.mock.calls[0][0] as {
      document: { width: number; height: number };
    };
    expect(call.document).toMatchObject({ width: 1080, height: 1080 });

    // Download público (sem cookie), só com a assinatura.
    const file = await http()
      .get(local(done.url))
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      })
      .expect(200);
    expect(file.headers['content-type']).toBe('image/png');
    expect(file.headers['x-content-type-options']).toBe('nosniff');
    expect(file.headers['content-disposition']).toMatch(/^attachment/);
    expect((file.body as Buffer).equals(PNG)).toBe(true);
    // Assinatura adulterada = 403 igual a qualquer outra falha.
    await http()
      .get(local(done.url).replace(/.$/, (c: string) => (c === '0' ? '1' : '0')))
      .expect(403);
    await http().get(`${BASE}/exports/${id}/file`).expect(403);

    // Vencido: vira "expired", o link deixa de funcionar e o arquivo é apagado.
    await prisma.canvasExport.update({
      where: { id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    await http().get(local(done.url)).expect(403);
    const expired = await http().get(`${BASE}/exports/${id}`).set('Cookie', a.cookie).expect(200);
    expect(expired.body).toEqual({ id, status: 'expired' });
    expect(readdirSync(UPLOAD_DIR).filter((f) => f.endsWith('.png'))).not.toContain(`${id}.png`);
  });

  it('com o renderizador real, o arquivo baixado é um PNG de verdade na dimensão da arte', async () => {
    const a = await createUser('a');
    const design = await designFor(a.id);
    const real = new NapiCanvasRenderer();
    rendererMock.render.mockImplementation((input) => real.render(input));
    const { body } = await http()
      .post(`${BASE}/designs/${design.id}/export`)
      .set('Cookie', a.cookie)
      .expect(202);
    const done = await waitFor(a.cookie, body.id, 'done');
    const file = await http()
      .get(local(done.url))
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      })
      .expect(200);
    const png = file.body as Buffer;
    expect(png.subarray(1, 4).toString()).toBe('PNG');
    // Cabeçalho IHDR: largura e altura nos bytes 16..24.
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1080, 1080]);
  });

  it('renderizador indisponível: o pedido termina em failed com código fixo, sem PNG', async () => {
    const a = await createUser('a');
    const design = await designFor(a.id);
    rendererMock.render.mockRejectedValue(new CanvasRenderError('CANVAS_RENDERER_UNAVAILABLE'));
    const { body } = await http()
      .post(`${BASE}/designs/${design.id}/export`)
      .set('Cookie', a.cookie)
      .expect(202);
    const failed = await waitFor(a.cookie, body.id, 'failed');
    expect(failed).toEqual({
      id: body.id,
      status: 'failed',
      errorCode: 'CANVAS_RENDERER_UNAVAILABLE',
    });
    expect(rendererMock.render).toHaveBeenCalledTimes(1); // falha prevista não é repetida pela fila
  });

  it('segundo pedido da mesma arte enquanto o primeiro está em andamento devolve o mesmo (200)', async () => {
    const a = await createUser('a');
    const design = await designFor(a.id);
    let release!: () => void;
    rendererMock.render.mockImplementation(
      () => new Promise<Buffer>((r) => (release = () => r(PNG))),
    );
    const first = await http()
      .post(`${BASE}/designs/${design.id}/export`)
      .set('Cookie', a.cookie)
      .expect(202);
    const second = await http()
      .post(`${BASE}/designs/${design.id}/export`)
      .set('Cookie', a.cookie)
      .expect(200);
    expect(second.body.id).toBe(first.body.id);
    expect(await prisma.canvasExport.count({ where: { userId: a.id } })).toBe(1);
    for (let i = 0; i < 40 && !release; i++) await new Promise((r) => setTimeout(r, 100));
    release();
    await waitFor(a.cookie, first.body.id, 'done');
  });

  it('isolamento: B recebe 404 ao pedir a exportação da arte do A e ao consultar o pedido do A; arte comum só', async () => {
    const a = await createUser('a');
    const b = await createUser('b');
    const design = await designFor(a.id);
    const template = await prisma.canvasDesign.create({
      data: { userId: a.id, name: 'M', format: 'feed', document: DOC, isTemplate: true },
    });
    rendererMock.render.mockResolvedValue(PNG);
    const { body } = await http()
      .post(`${BASE}/designs/${design.id}/export`)
      .set('Cookie', a.cookie)
      .expect(202);
    await http().post(`${BASE}/designs/${design.id}/export`).set('Cookie', b.cookie).expect(404);
    await http().get(`${BASE}/exports/${body.id}`).set('Cookie', b.cookie).expect(404);
    await http().post(`${BASE}/designs/${template.id}/export`).set('Cookie', a.cookie).expect(404); // modelo não exporta
    expect(await prisma.canvasExport.count({ where: { userId: b.id } })).toBe(0);
    await waitFor(a.cookie, body.id, 'done');
  });

  it('sem login: 401 ao pedir e ao consultar', async () => {
    const id = '00000000-0000-4000-8000-000000000001';
    await http().post(`${BASE}/designs/${id}/export`).expect(401);
    await http().get(`${BASE}/exports/${id}`).expect(401);
  });

  it('apagar a arte apaga os pedidos dela (cascata) e os PNG do armazenamento', async () => {
    const a = await createUser('a');
    const design = await designFor(a.id);
    rendererMock.render.mockResolvedValue(PNG);
    const { body } = await http()
      .post(`${BASE}/designs/${design.id}/export`)
      .set('Cookie', a.cookie)
      .expect(202);
    await waitFor(a.cookie, body.id, 'done');
    expect(readdirSync(UPLOAD_DIR)).toContain(`${body.id}.png`);
    await http().delete(`${BASE}/designs/${design.id}`).set('Cookie', a.cookie).expect(204);
    expect(await prisma.canvasExport.count({ where: { designId: design.id } })).toBe(0);
    expect(readdirSync(UPLOAD_DIR)).not.toContain(`${body.id}.png`);
  });

  it('varredura: PNG vencido que ninguém consultou é apagado do armazenamento e do banco depois de 24 h', async () => {
    const a = await createUser('a');
    const design = await designFor(a.id);
    rendererMock.render.mockResolvedValue(PNG);
    const { body } = await http()
      .post(`${BASE}/designs/${design.id}/export`)
      .set('Cookie', a.cookie)
      .expect(202);
    await waitFor(a.cookie, body.id, 'done');
    expect(readdirSync(UPLOAD_DIR)).toContain(`${body.id}.png`);

    await prisma.canvasExport.update({
      where: { id: body.id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    const svc = app.get(CanvasExportsService);
    expect((await svc.sweep()).expired).toBeGreaterThanOrEqual(1);
    expect(readdirSync(UPLOAD_DIR)).not.toContain(`${body.id}.png`);
    expect((await prisma.canvasExport.findUniqueOrThrow({ where: { id: body.id } })).status).toBe(
      'EXPIRED',
    );

    // Só some do banco depois de 24 h terminado.
    await prisma.$executeRaw`UPDATE "CanvasExport" SET "updatedAt" = now() - interval '25 hours' WHERE id = ${body.id}`;
    await svc.sweep();
    expect(await prisma.canvasExport.count({ where: { id: body.id } })).toBe(0);
  });
});
