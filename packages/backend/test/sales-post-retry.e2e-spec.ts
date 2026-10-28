/**
 * QA da change make-sales-post-dispatch-retry-safe (task 4.3): prova com Postgres e Redis
 * reais e o worker BullMQ real. Requer um Postgres/Redis locais; NÃO roda no CI padrão.
 *
 *   QA_E2E_API=http://127.0.0.1:3101 QA_E2E_DATABASE_URL=postgresql://... QA_E2E_REDIS_URL=redis://127.0.0.1:6379/9
 *   yarn jest --config ./test/jest-e2e.json --testPathPattern=sales-post-retry
 *
 * Pula sozinho se as variáveis QA_E2E_* não existirem.
 */
import { PrismaPg } from '@prisma/adapter-pg';
import { Queue } from 'bullmq';
import { createCipheriv, createHash, randomBytes, scryptSync } from 'crypto';
import { createServer, Server } from 'http';
import { sign } from 'jsonwebtoken';
import { AddressInfo } from 'net';
import request from 'supertest';
import { PrismaClient } from '../generated/prisma/client';

// O backend real (worker BullMQ incluso) roda em outro processo (`nest start`) com as MESMAS
// variáveis abaixo; o teste só fala HTTP + Prisma. Sobe a API em QA_E2E_API (ex.: http://127.0.0.1:3101).
const API = process.env.QA_E2E_API;
const DB = process.env.QA_E2E_DATABASE_URL;
const REDIS = process.env.QA_E2E_REDIS_URL;
const JWT_SECRET = process.env.QA_E2E_JWT_SECRET ?? 'qa-e2e-jwt-secret-0123456789abcdef';
const ENC_KEY = process.env.QA_E2E_ENCRYPTION_KEY ?? 'qa-e2e-encryption-key-0123456789';
const maybe = API && DB && REDIS ? describe : describe.skip;

// Mesmo algoritmo de CredentialCryptoService.encrypt (aes-256-gcm, scrypt).
function encrypt(plaintext: string): string {
  const iv = randomBytes(12);
  const key = scryptSync(ENC_KEY, 'feedback-pro-social-connection-credential', 32);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const data = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  return [iv, cipher.getAuthTag(), data].map((b) => b.toString('hex')).join(':');
}

const SECRET = 'QA-SECRET-WEBHOOK-TOKEN';

maybe('sales post retry (Postgres + Redis + BullMQ reais)', () => {
  jest.setTimeout(120_000);

  let prisma: PrismaClient;
  const servers: Server[] = [];
  const hits = { good: 0, perm: 0 };

  const listen = (handler: (res: import('http').ServerResponse) => void, key: 'good' | 'perm') =>
    new Promise<string>((resolve) => {
      const s = createServer((_req, res) => {
        hits[key]++;
        _req.resume();
        handler(res);
      }).listen(0, '127.0.0.1', () => {
        servers.push(s);
        resolve(`http://127.0.0.1:${(s.address() as AddressInfo).port}/api/webhooks/1/${SECRET}`);
      });
    });

  beforeAll(() => {
    prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: DB }) });
  });

  afterAll(async () => {
    servers.forEach((s) => s.close());
    await prisma.$disconnect();
  });

  it('canal bom SENT uma vez, canal permanente FAILED sem retry, canal fora do ar tenta 3x e termina FAILED', async () => {
    const suffix = Date.now();
    const plan = await prisma.plan.upsert({
      where: { tier_billingCycle: { tier: 'PRO', billingCycle: 'MONTHLY' } },
      update: { apiEnabled: true },
      create: {
        tier: 'PRO',
        billingCycle: 'MONTHLY',
        name: 'QA',
        priceInCents: 0,
        apiEnabled: true,
      },
    });
    const mkUser = (tag: string) =>
      prisma.user.create({
        data: {
          name: `qa-${tag}`,
          email: `qa-${tag}-${suffix}@example.test`,
          subscription: { create: { planId: plan.id, status: 'ACTIVE' } },
        },
      });
    const owner = await mkUser('owner');
    const stranger = await mkUser('stranger');

    const cookieFor = async (userId: string) => {
      const token = sign(
        { sub: userId, email: 'x@example.test', role: 'USER', name: 'qa' },
        JWT_SECRET,
        {
          expiresIn: '1h',
        },
      );
      await prisma.session.create({
        data: {
          userId,
          token: createHash('sha256').update(token).digest('hex'),
          expiresAt: new Date(Date.now() + 3600_000),
        },
      });
      return `access_token=${token}`;
    };
    const ownerCookie = await cookieFor(owner.id);
    const strangerCookie = await cookieFor(stranger.id);

    const goodUrl = await listen((res) => res.writeHead(204).end(), 'good');
    const permUrl = await listen((res) => res.writeHead(401).end('THIRD-PARTY-BODY'), 'perm');
    const badUrl = `http://127.0.0.1:1/api/webhooks/1/${SECRET}`; // recusa conexão

    const mkConn = (label: string, webhookUrl: string) =>
      prisma.socialConnection.create({
        data: {
          userId: owner.id,
          platform: 'DISCORD',
          label,
          credential: encrypt(JSON.stringify({ webhookUrl })),
        },
      });
    const good = await mkConn('bom', goodUrl);
    const perm = await mkConn('permanente', permUrl);
    const bad = await mkConn('fora-do-ar', badUrl);

    const created = await request(API!)
      .post('/api/v1/automation/posts')
      .set('Cookie', ownerCookie)
      .send({ message: 'Oferta QA', connectionIds: [good.id, perm.id, bad.id] });
    expect(created.status).toBe(201);
    const postId = created.body.id as string;

    // Amostra os estados até o post fechar (guarda as transições distintas).
    const seen: string[] = [];
    const deadline = Date.now() + 90_000;
    let finalStatus = '';
    while (Date.now() < deadline) {
      const post = await prisma.salesPost.findUniqueOrThrow({
        where: { id: postId },
        select: { status: true, targets: { select: { connectionId: true, status: true } } },
      });
      const label = (id: string) => post.targets.find((t) => t.connectionId === id)?.status;
      const snap = `post=${post.status} bom=${label(good.id)} perm=${label(perm.id)} fora=${label(bad.id)}`;
      if (seen[seen.length - 1] !== snap) seen.push(snap);
      if (post.status !== 'SCHEDULED') {
        finalStatus = post.status;
        break;
      }
      await new Promise((r) => setTimeout(r, 250));
    }
    // eslint-disable-next-line no-console
    console.info('TRANSICOES\n' + seen.join('\n'));

    expect(finalStatus).toBe('FAILED');
    expect(seen[0]).toContain('post=SCHEDULED');
    // Enquanto havia retry pendente o post ficou SCHEDULED com o bom já SENT.
    expect(seen).toContain('post=SCHEDULED bom=SENT perm=FAILED fora=SCHEDULED');
    expect(seen[seen.length - 1]).toBe('post=FAILED bom=SENT perm=FAILED fora=FAILED');

    // O canal bom e o permanente receberam exatamente 1 requisição (sem duplicata).
    expect(hits).toEqual({ good: 1, perm: 1 });

    // O job fez 3 tentativas (isLastAttempt na 3a) e terminou falho.
    const queue = new Queue('sales-post-dispatch', { connection: { url: REDIS } as never });
    const jobs = await queue.getFailed();
    const job = jobs.find((j) => j.data.salesPostId === postId);
    // eslint-disable-next-line no-console
    console.info(
      `JOB attemptsMade=${job?.attemptsMade} attempts=${job?.opts.attempts} reason=${job?.failedReason}`,
    );
    expect(job?.attemptsMade).toBe(3);
    await queue.close();

    // GET /automation/posts/:id pelo dono: sem corpo de terceiro nem credencial.
    const got = await request(API!)
      .get(`/api/v1/automation/posts/${postId}`)
      .set('Cookie', ownerCookie);
    expect(got.status).toBe(200);
    // eslint-disable-next-line no-console
    console.info('GET ' + JSON.stringify(got.body.targets));
    expect(JSON.stringify(got.body)).not.toContain(SECRET);
    expect(JSON.stringify(got.body)).not.toContain('THIRD-PARTY-BODY');

    // Outro usuário não enxerga o post.
    const foreign = await request(API!)
      .get(`/api/v1/automation/posts/${postId}`)
      .set('Cookie', strangerCookie);
    expect(foreign.status).toBe(404);
    const noAuth = await request(API!).get(`/api/v1/automation/posts/${postId}`);
    expect(noAuth.status).toBe(401);

    // Limpeza do que este teste criou (o banco é descartável).
    await prisma.user.deleteMany({ where: { id: { in: [owner.id, stranger.id] } } });
  });

  it('retry recupera: 503 na 1a tentativa e 204 na 2a deixa tudo SENT, sem reenviar ao canal já SENT; canal desativado fica FAILED', async () => {
    const plan = await prisma.plan.findFirstOrThrow({
      where: { tier: 'PRO', billingCycle: 'MONTHLY' },
    });
    const user = await prisma.user.create({
      data: {
        name: 'qa-recover',
        email: `qa-recover-${Date.now()}@example.test`,
        subscription: { create: { planId: plan.id, status: 'ACTIVE' } },
      },
    });
    const calls = { ok: 0, flaky: 0, off: 0 };
    const mk = (
      key: keyof typeof calls,
      handler: (n: number, res: import('http').ServerResponse) => void,
    ) =>
      new Promise<string>((resolve) => {
        const srv = createServer((req, res) => {
          req.resume();
          handler(++calls[key], res);
        }).listen(0, '127.0.0.1', () => {
          servers.push(srv);
          resolve(`http://127.0.0.1:${(srv.address() as AddressInfo).port}/hook/${SECRET}`);
        });
      });
    const okUrl = await mk('ok', (_n, res) => res.writeHead(204).end());
    const flakyUrl = await mk('flaky', (n, res) =>
      res.writeHead(n === 1 ? 503 : 204).end('THIRD-PARTY-BODY'),
    );
    const offUrl = await mk('off', (_n, res) => res.writeHead(204).end());
    const conn = (label: string, url: string, isActive = true) =>
      prisma.socialConnection.create({
        data: {
          userId: user.id,
          platform: 'DISCORD',
          label,
          isActive,
          credential: encrypt(JSON.stringify({ webhookUrl: url })),
        },
      });
    const [a, b] = [await conn('ok', okUrl), await conn('flaky', flakyUrl)];

    const post = await prisma.salesPost.create({
      data: {
        userId: user.id,
        message: 'Oferta recuperação',
        status: 'SCHEDULED',
        targets: {
          create: [
            { connectionId: a.id, status: 'SCHEDULED' },
            { connectionId: b.id, status: 'SCHEDULED' },
          ],
        },
      },
    });
    const queue = new Queue('sales-post-dispatch', { connection: { url: REDIS } as never });
    await queue.add(
      'dispatch',
      { salesPostId: post.id },
      { attempts: 3, backoff: { type: 'exponential', delay: 5000 } },
    );

    const deadline = Date.now() + 60_000;
    let status = '';
    while (Date.now() < deadline) {
      const cur = await prisma.salesPost.findUniqueOrThrow({
        where: { id: post.id },
        select: { status: true },
      });
      if (cur.status !== 'SCHEDULED') {
        status = cur.status;
        break;
      }
      await new Promise((r) => setTimeout(r, 250));
    }
    const targets = await prisma.salesPostTarget.findMany({
      where: { salesPostId: post.id },
      select: { status: true, errorMessage: true },
    });
    expect(status).toBe('SENT');
    expect(targets.every((t) => t.status === 'SENT')).toBe(true);
    expect(calls).toMatchObject({ ok: 1, flaky: 2 });

    // Conexão desativada depois do agendamento: falha permanente "Canal desativado", sem retry nem chamada.
    const off = await conn('off', offUrl, false);
    const post2 = await prisma.salesPost.create({
      data: {
        userId: user.id,
        message: 'x',
        status: 'SCHEDULED',
        targets: { create: [{ connectionId: off.id, status: 'SCHEDULED' }] },
      },
    });
    await queue.add(
      'dispatch',
      { salesPostId: post2.id },
      { attempts: 3, backoff: { type: 'exponential', delay: 5000 } },
    );
    let s2 = '';
    for (let i = 0; i < 120 && !s2; i++) {
      const cur = await prisma.salesPost.findUniqueOrThrow({
        where: { id: post2.id },
        select: { status: true, targets: { select: { errorMessage: true } } },
      });
      if (cur.status !== 'SCHEDULED') s2 = `${cur.status}:${cur.targets[0].errorMessage}`;
      else await new Promise((r) => setTimeout(r, 250));
    }
    expect(s2).toBe('FAILED:Canal desativado');
    expect(calls.off).toBe(0);
    await queue.close();
    await prisma.user.delete({ where: { id: user.id } });
  });
});
