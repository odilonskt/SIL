/**
 * E2E do upload de imagem do canvas (#866, BR-CANV-004/010): validação do arquivo, URL assinada, posse e exclusão.
 * Roda o AppModule com Postgres e Redis do .env. O diretório de upload é temporário e removido no fim. O throttler
 * (Redis) limita o POST a 10/min por IP e sobrevive entre execuções: espere 1 minuto entre duas rodadas.
 *   npx jest --config ./test/jest-e2e.json --runInBand canvas-uploads
 */
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import { createHash, randomUUID } from 'crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync, readdirSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import request from 'supertest';
import { applyBodyParsers } from '../src/config/canvas-body-parser';
import { sealToken } from '../src/modules/auth/utils/cookie-token-crypto';
import { signUpload } from '../src/modules/canvas/utils/signed-url.util';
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

const BASE = '/api/v1/canvas/uploads';
const DOC_TEXT = readFileSync(join(__dirname, '../src/modules/canvas/fixtures/feed.json'), 'utf8');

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

describe('Canvas uploads (e2e)', () => {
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

  const http = () => request(app.getHttpServer());
  const rows = (userId: string) => prisma.canvasUpload.count({ where: { userId } });
  const files = () => readdirSync(UPLOAD_DIR).length;
  const post = (cookie: string, buf: Buffer, rights?: string) => {
    const r = http().post(BASE).set('Cookie', cookie);
    if (rights !== undefined) r.field('rightsConfirmed', rights);
    return r.attach('file', buf, { filename: 'imagem.png' });
  };

  it('POST: valida o arquivo, grava só o aceito e aplica o rate limit', async () => {
    const a = await createUser('up');
    const ok = await post(a.cookie, pngBuffer(800, 600), 'true');
    expect(ok.status).toBe(201);
    expect(ok.body).toMatchObject({ mimeType: 'image/png', width: 800, height: 600 });
    expect(Object.keys(ok.body).sort()).toEqual([
      'expiresAt',
      'height',
      'id',
      'mimeType',
      'sizeBytes',
      'url',
      'width',
    ]);
    expect(files()).toBe(1);

    const svg = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
    );
    const html = Buffer.from('<html><script>alert(1)</script></html>');
    for (const bad of [svg, html, pngBuffer(5000, 4000)]) {
      expect((await post(a.cookie, bad, 'true')).status).toBe(400);
    }
    for (const rights of [undefined, 'false', '1', 'TRUE']) {
      expect((await post(a.cookie, pngBuffer(10, 10), rights)).status).toBe(400);
    }
    const big = Buffer.concat([pngBuffer(10, 10), Buffer.alloc(10 * 1024 * 1024)]);
    expect((await post(a.cookie, big, 'true')).status).toBe(413);

    expect(await rows(a.id)).toBe(1);
    expect(files()).toBe(1);

    const statuses = [
      (await post(a.cookie, pngBuffer(10, 10), 'true')).status,
      (await post(a.cookie, pngBuffer(10, 10), 'true')).status,
    ];
    expect(statuses).toContain(429);
  });

  it('URL assinada: dono abre; vencida, adulterada e sem assinatura = o mesmo 403; B recebe 404 em /url', async () => {
    const a = await createUser('url-a');
    const b = await createUser('url-b');
    const id = await seedUpload(a.id);

    const urlRes = await http().get(`${BASE}/${id}/url`).set('Cookie', a.cookie);
    expect(urlRes.status).toBe(200);
    const link = new URL(urlRes.body.url as string, 'http://localhost');
    const path = `${link.pathname}${link.search}`;

    const ok = await http().get(path); // sem cookie: só a assinatura
    expect(ok.status).toBe(200);
    expect(ok.headers['content-type']).toContain('image/png');
    expect(ok.headers['x-content-type-options']).toBe('nosniff');
    expect(ok.headers['content-disposition']).toBe('inline; filename="imagem.png"');
    expect(ok.headers['cross-origin-resource-policy']).toBe('cross-origin');
    expect(ok.headers['content-security-policy']).toBe("default-src 'none'; sandbox");

    const expires = Number(link.searchParams.get('expires'));
    const sig = link.searchParams.get('signature') as string;
    const past = Math.floor(Date.now() / 1000) - 10;
    const other = randomUUID();
    const bad = [
      `${BASE}/${id}/file?expires=${past}&signature=${signUpload(SECRET, id, past)}`,
      `${BASE}/${id}/file?expires=${expires + 1}&signature=${sig}`,
      `${BASE}/${other}/file?expires=${expires}&signature=${sig}`,
      `${BASE}/${id}/file?expires=${expires}&signature=${'0'.repeat(64)}`,
      `${BASE}/${id}/file`,
      `${BASE}/${other}/file?expires=${expires}&signature=${signUpload(SECRET, other, expires)}`,
    ];
    for (const p of bad) {
      const res = await http().get(p);
      expect(res.status).toBe(403);
      expect(res.body.message).toBe('Link inválido ou expirado');
    }

    const foreign = await http().get(`${BASE}/${id}/url`).set('Cookie', b.cookie);
    expect(foreign.status).toBe(404);
    expect(foreign.body.message).toBe('Imagem não encontrada');
  });

  it('DELETE: B = 404; em uso = 409; livre remove linha e arquivo', async () => {
    const a = await createUser('del-a');
    const b = await createUser('del-b');
    const used = await seedUpload(a.id);
    const free = await seedUpload(a.id);

    expect((await http().delete(`${BASE}/${free}`).set('Cookie', b.cookie)).status).toBe(404);
    expect(await prisma.canvasUpload.count({ where: { id: free } })).toBe(1);

    const doc = JSON.parse(DOC_TEXT) as { layers: Array<{ uploadId?: string }> };
    let first = true;
    for (const layer of doc.layers) {
      if (!layer.uploadId) continue;
      layer.uploadId = first ? used : await seedUpload(a.id);
      first = false;
    }
    const design = await http()
      .post('/api/v1/canvas/designs')
      .set('Cookie', a.cookie)
      .send({ name: 'usa', document: doc });
    expect(design.status).toBe(201);

    const inUse = await http().delete(`${BASE}/${used}`).set('Cookie', a.cookie);
    expect(inUse.status).toBe(409);
    expect(inUse.body.code).toBe('CANVAS_UPLOAD_IN_USE');
    expect(await prisma.canvasUpload.count({ where: { id: used } })).toBe(1);

    const gone = await http().delete(`${BASE}/${free}`).set('Cookie', a.cookie);
    expect(gone.status).toBe(204);
    expect(await prisma.canvasUpload.count({ where: { id: free } })).toBe(0);
    expect(existsSync(join(UPLOAD_DIR, `${free}.png`))).toBe(false);
  });

  it('B com uploadId do A: criar arte = 404 e nenhuma arte é criada', async () => {
    const a = await createUser('own-a');
    const b = await createUser('own-b');
    const aUpload = await seedUpload(a.id);
    const doc = JSON.parse(DOC_TEXT) as { layers: Array<{ uploadId?: string }> };
    for (const layer of doc.layers) if (layer.uploadId) layer.uploadId = aUpload;

    const res = await http()
      .post('/api/v1/canvas/designs')
      .set('Cookie', b.cookie)
      .send({ name: 'x', document: doc });
    expect(res.status).toBe(404);
    expect(res.body.message).toBe('Imagem não encontrada');
    expect(await prisma.canvasDesign.count({ where: { userId: b.id } })).toBe(0);
  });

  it('B com uploadId do A: atualizar e duplicar arte = 404 e a arte do B não muda', async () => {
    const a = await createUser('own2-a');
    const b = await createUser('own2-b');
    const aUpload = await seedUpload(a.id);
    const clean = JSON.parse(DOC_TEXT) as { layers: Array<{ uploadId?: string }> };
    for (const layer of clean.layers) if (layer.uploadId) layer.uploadId = await seedUpload(b.id);
    const created = await http()
      .post('/api/v1/canvas/designs')
      .set('Cookie', b.cookie)
      .send({ name: 'minha', document: clean });
    expect(created.status).toBe(201);
    const designId = created.body.id as string;

    const stolen = JSON.parse(DOC_TEXT) as { layers: Array<{ uploadId?: string }> };
    for (const layer of stolen.layers) if (layer.uploadId) layer.uploadId = aUpload;
    const patch = await http()
      .patch(`/api/v1/canvas/designs/${designId}`)
      .set('Cookie', b.cookie)
      .send({ document: stolen });
    expect(patch.status).toBe(404);
    expect(patch.body.message).toBe('Imagem não encontrada');

    // Documento gravado com upload alheio (ex.: dado legado): duplicar também não propaga.
    const planted = await prisma.canvasDesign.create({
      data: {
        userId: b.id,
        name: 'plantada',
        format: created.body.format,
        document: stolen as object,
      },
    });
    const dup = await http()
      .post(`/api/v1/canvas/designs/${planted.id}/duplicate`)
      .set('Cookie', b.cookie);
    expect(dup.status).toBe(404);
    expect(await prisma.canvasDesign.count({ where: { userId: b.id } })).toBe(2);

    const kept = await prisma.canvasDesign.findUnique({ where: { id: designId } });
    expect(JSON.stringify(kept?.document)).not.toContain(aUpload);
  });
  it('DELETE de upload e PATCH de arte ao mesmo tempo nunca deixam a arte com imagem apagada', async () => {
    const a = await createUser('race-a');
    type Doc = { format: string; layers: Array<{ uploadId?: string }> };
    const base = JSON.parse(DOC_TEXT) as Doc;
    // Documento sem imagem: a arte começa sem usar o upload, então o DELETE só é recusado se o PATCH ganhar.
    const clean = { ...base, layers: base.layers.filter((l) => !l.uploadId) };
    const withImage = (uploadId: string): Doc => {
      let first = true;
      return {
        ...base,
        layers: base.layers.map((l) => {
          if (!l.uploadId) return l;
          const next = { ...l, uploadId: first ? uploadId : '' };
          first = false;
          return next;
        }),
      };
    };

    const outcomes = new Set<string>();
    for (let i = 0; i < 10; i++) {
      const uploadId = await seedUpload(a.id);
      const design = await prisma.canvasDesign.create({
        data: {
          userId: a.id,
          name: `corrida-${i}`,
          format: clean.format as 'feed',
          document: clean as object,
        },
      });
      // Só a primeira camada com imagem usa o upload; as demais ficam de fora para o documento seguir válido.
      const doc = withImage(uploadId);
      doc.layers = doc.layers.filter((l) => l.uploadId !== '');

      const [patch, del] = await Promise.all([
        http()
          .patch(`/api/v1/canvas/designs/${design.id}`)
          .set('Cookie', a.cookie)
          .send({ document: doc }),
        http().delete(`${BASE}/${uploadId}`).set('Cookie', a.cookie),
      ]);

      // Os dois caminhos válidos: o PATCH ganha (200 + DELETE 409) ou o DELETE ganha (204 + PATCH 404).
      outcomes.add(`${patch.status}/${del.status}`);
      expect([patch.status, del.status]).not.toContain(429);
      expect(['200/409', '404/204']).toContain(`${patch.status}/${del.status}`);

      // Invariante: arte que referencia o upload implica upload existente.
      const saved = await prisma.canvasDesign.findUnique({ where: { id: design.id } });
      const referenced = JSON.stringify(saved?.document).includes(uploadId);
      const exists = (await prisma.canvasUpload.count({ where: { id: uploadId } })) === 1;
      expect(referenced && !exists).toBe(false);
    }
    expect(outcomes.size).toBeGreaterThan(0);
  });
});
