/**
 * Teste de segurança por HTTP contra o backend REAL (dist/src/main.js, NODE_ENV=production), com Postgres e Redis
 * descartáveis. Não toca em serviço de terceiro: nenhuma chave real entra no ambiente da API.
 *
 * Tudo de uma vez (sobe os containers, migra, compila, testa e remove): `yarn test:security` na raiz.
 *
 * Pula sozinho sem SECURITY_E2E_DATABASE_URL (o CI roda os e2e sem isso) e se recusa a rodar fora de localhost.
 * Cada recusa confere o status E que o banco inteiro não mudou (fora as tabelas de log).
 */
import { PrismaPg } from '@prisma/adapter-pg';
import { ChildProcess, spawn } from 'child_process';
import { createHmac, generateKeyPairSync, randomBytes, randomUUID } from 'crypto';
import { existsSync, mkdtempSync, rmSync } from 'fs';
import Redis from 'ioredis';
import { sign } from 'jsonwebtoken';
import { AddressInfo, createServer } from 'net';
import { generate } from 'otplib';
import { tmpdir } from 'os';
import { join, resolve } from 'path';
import { Client } from 'pg';
import request from 'supertest';
import { PrismaClient } from '../generated/prisma/client';
import { hashPassword } from '../src/modules/auth/utils/password.util';

const DB = process.env.SECURITY_E2E_DATABASE_URL;
const REDIS = process.env.SECURITY_E2E_REDIS_URL;

const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]'];
function assertLocal(name: string, value: string | undefined): void {
  const url = value ? new URL(value) : null;
  // `?host=` do pg sobrepõe o host da URL.
  if (!url || !LOCAL_HOSTS.includes(url.hostname) || url.searchParams.has('host')) {
    throw new Error(`${name} precisa apontar para localhost: este teste cria e altera dados`);
  }
}
if (DB) {
  assertLocal('SECURITY_E2E_DATABASE_URL', DB);
  assertLocal('SECURITY_E2E_REDIS_URL', REDIS);
}

const secret = () => randomBytes(32).toString('hex');
const discordKey = generateKeyPairSync('ed25519')
  .publicKey.export({ format: 'der', type: 'spki' })
  .subarray(-32)
  .toString('hex');

const FRONTEND = 'http://localhost:3000';
const EVIL = 'https://evil.example';
const PASSWORD = `Sec-${randomBytes(9).toString('hex')}`;
const NONE_ID = '00000000-0000-4000-8000-000000000000';

const APP_SECRETS = {
  JWT_SECRET: secret(),
  JWT_COOKIE_ENCRYPTION_KEY: secret(),
  CREDENTIAL_ENCRYPTION_KEY: secret(),
  LOG_PII_HMAC_KEY: secret(),
  CANVAS_UPLOAD_URL_SECRET: secret(),
  MERCADOPAGO_ACCESS_TOKEN: `APP_USR-fake-${secret()}`,
  MERCADOPAGO_WEBHOOK_SECRET: secret(),
  TELEGRAM_WEBHOOK_SECRET: secret(),
  DISCORD_PUBLIC_KEY: discordKey,
};

// Rotas que respondem sem sessão de propósito (@Public sem ApiKeyGuard). Rota pública nova precisa entrar aqui.
const PUBLIC_ROUTES = new Set([
  'get /api/v1',
  'post /api/v1/auth/register',
  'post /api/v1/auth/verify-email',
  'post /api/v1/auth/login',
  'post /api/v1/auth/oauth/confirm-link',
  'post /api/v1/auth/2fa/login',
  'post /api/v1/auth/forgot-password',
  'post /api/v1/auth/reset-password',
  'get /api/v1/auth/google',
  'get /api/v1/auth/google/callback',
  'get /api/v1/r/{id}',
  'get /api/v1/automation/posts/feed/public',
  'get /api/v1/automation/tiktok/callback',
  'get /api/v1/canvas/exports/{id}/file',
  'get /api/v1/canvas/uploads/{id}/file',
  'get /api/v1/categories',
  'get /api/v1/categories/{id}',
  'post /api/v1/discord-bot/interactions',
  'get /api/v1/status',
  'get /api/v1/status/live',
  'post /api/v1/status/subscribe',
  'post /api/v1/status/confirm',
  'post /api/v1/status/unsubscribe',
  'get /api/v1/status/unsubscribe',
  'get /api/v1/status/incidents',
  'get /api/v1/legal/terms',
  'get /api/v1/payments/plans',
  'post /api/v1/payments/webhooks/mercadopago',
  'post /api/v1/payments/funnel',
  'get /api/v1/products',
  'get /api/v1/products/stats',
  'get /api/v1/products/{id}',
  'get /api/v1/referrals/validate',
  'post /api/v1/telegram-bot/webhook',
]);

// Tabelas só de trilha/telemetria: podem ganhar linha numa requisição recusada.
const LOG_TABLES = [
  '_prisma_migrations',
  'AuditLog',
  'RequestLog',
  'UserIpSession',
  'LoginAttempt',
  'ApiKeyRequestLog',
  'ProductViewLog',
];

interface App {
  url: string;
  proc: ChildProcess;
  cwd: string;
  logs: () => string;
}

const freePort = () =>
  new Promise<number>((res) => {
    const server = createServer().listen(0, '127.0.0.1', () => {
      const { port } = server.address() as AddressInfo;
      server.close(() => res(port));
    });
  });

async function startApp(nodeEnv: 'production' | 'test'): Promise<App> {
  const main = resolve(__dirname, '../dist/src/main.js');
  if (!existsSync(main)) {
    throw new Error('dist/src/main.js não existe: rode `yarn build` em packages/backend');
  }
  const port = await freePort();
  // Fora do repositório: nenhum .env de desenvolvedor é lido e uploads/ não suja a árvore.
  const cwd = mkdtempSync(join(tmpdir(), 'sil-sectest-'));
  let output = '';
  const system = Object.fromEntries(
    ['PATH', 'Path', 'SystemRoot', 'TEMP', 'TMP', 'HOME', 'USERPROFILE']
      .filter((key) => process.env[key])
      .map((key) => [key, process.env[key]]),
  );
  const proc = spawn(process.execPath, [main], {
    cwd,
    env: {
      ...system,
      ...APP_SECRETS,
      NODE_ENV: nodeEnv,
      PORT: String(port),
      DATABASE_URL: DB,
      REDIS_URL: REDIS,
      FRONTEND_URL: FRONTEND,
      API_BASE_URL: 'http://localhost:3001',
      PAYMENT_ALERT_EMAIL: 'alerts@example.test',
      CHATBOT_ENABLED: 'true',
      SIGNUP_TRIAL_DAYS: '0',
    },
  });
  proc.stdout.on('data', (chunk) => (output += chunk));
  proc.stderr.on('data', (chunk) => (output += chunk));

  const url = `http://127.0.0.1:${port}`;
  for (let attempt = 0; attempt < 120; attempt++) {
    if (proc.exitCode !== null) break;
    try {
      if ((await fetch(`${url}/api/v1/status/live`)).ok) {
        return { url, proc, cwd, logs: () => output };
      }
    } catch {
      // ainda subindo
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  proc.kill();
  throw new Error(`a API não subiu:\n${output.slice(-4000)}`);
}

async function stopApp(app: App | undefined): Promise<void> {
  if (!app) return;
  if (app.proc.exitCode === null) {
    const exited = new Promise((r) => app.proc.once('exit', r));
    app.proc.kill();
    await exited;
  }
  rmSync(app.cwd, { recursive: true, force: true, maxRetries: 5 });
}

interface Actor {
  id: string;
  email: string;
  cookie: string;
}

type Method = 'get' | 'post' | 'put' | 'patch' | 'delete';

interface Attack {
  method: Method;
  path: string;
  body?: object;
  /** false = não há chamada equivalente do dono que valha como controle (efeito externo ou pré-condição). */
  control?: false;
}

(DB ? describe : describe.skip)('segurança: API real por HTTP', () => {
  jest.setTimeout(120_000);

  let app: App;
  let prisma: PrismaClient;
  let sql: Client;
  let redis: Redis;
  let tables: string[];
  let planId: string;
  let categoryId: string;
  let alice: Actor; // dona dos recursos
  let bob: Actor; // atacante, mesmo plano
  let admin: Actor;

  const http = () => request(app.url);

  const call = (actor: Actor | null, method: Method, path: string, body?: object) => {
    const req = http()[method](`/api/v1${path}`);
    if (actor) req.set('Cookie', actor.cookie);
    return body ? req.send(body) : req;
  };

  /** Zera só os contadores do throttler (por IP e rota); os de senha/2FA errados ficam. */
  const resetThrottle = async () => {
    for (const name of ['default', 'api-key']) {
      const keys = await redis.keys(`{*:${name}}:*`);
      if (keys.length) await redis.del(...keys);
    }
  };

  /** Hash de cada tabela de dados: qualquer linha criada, alterada ou apagada muda o resultado. */
  const fingerprint = async () => {
    const result: Record<string, string> = {};
    for (const table of tables) {
      // Uso de uma chave válida mexe também no `updatedAt` dela; nas outras tabelas ele segue valendo.
      const touched = table === 'ApiKey' ? " - 'updatedAt'" : '';
      const { rows } = await sql.query<{ h: string; n: string }>(
        `SELECT count(*) AS n, md5(coalesce(string_agg(r, ',' ORDER BY r), '')) AS h
           FROM (SELECT (to_jsonb(t) - 'lastUsedAt' - 'requestsCount'${touched})::text AS r FROM "${table}" t) s`,
      );
      result[table] = `${rows[0].n}:${rows[0].h}`;
    }
    return result;
  };

  /** A requisição é recusada com um dos status E nada muda no banco. */
  const refused = async (send: () => request.Test, statuses: number[]) => {
    await resetThrottle();
    const before = await fingerprint();
    const res = await send();
    const where = `${res.request.method} ${res.request.url} -> ${res.status} ${res.text?.slice(0, 200)}`;
    expect({ where, ok: statuses.includes(res.status) }).toEqual({ where, ok: true });
    expect({ where, db: await fingerprint() }).toEqual({ where, db: before });
    return res;
  };

  const cookieOf = (res: request.Response, name = 'access_token') =>
    ([res.headers['set-cookie'] ?? []].flat() as string[]).find((c) => c.startsWith(`${name}=`));

  const login = async (email: string) => {
    await resetThrottle();
    const res = await http().post('/api/v1/auth/login').send({ email, password: PASSWORD });
    expect(res.status).toBe(200);
    return res;
  };

  const createActor = async (tag: string, role: 'USER' | 'ADMIN' = 'USER'): Promise<Actor> => {
    const email = `${tag}-${randomUUID()}@example.test`;
    const user = await prisma.user.create({
      data: {
        name: `sec ${tag}`,
        email,
        role,
        password: await hashPassword(PASSWORD),
        emailVerifiedAt: new Date(),
        profile: { create: {} },
        subscription: { create: { planId, status: 'ACTIVE' } },
      },
    });
    const res = await login(email);
    return { id: user.id, email, cookie: cookieOf(res).split(';')[0] };
  };

  /** Chamada legítima que precisa dar certo (controle positivo e preparação). */
  const ok = async (actor: Actor | null, method: Method, path: string, body?: object) => {
    await resetThrottle();
    const res = await call(actor, method, path, body);
    const where = `${method} ${path} -> ${res.status} ${res.text?.slice(0, 300)}`;
    expect({ where, ok: res.status < 300 }).toEqual({ where, ok: true });
    return res;
  };

  beforeAll(async () => {
    prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: DB }) });
    sql = new Client({ connectionString: DB });
    await sql.connect();
    redis = new Redis(REDIS);
    const found = await sql.query<{ table_name: string }>(
      `SELECT table_name FROM information_schema.tables
        WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY 1`,
    );
    tables = found.rows.map((r) => r.table_name).filter((t) => !LOG_TABLES.includes(t));
    await resetThrottle();

    const planData = {
      name: 'Segurança',
      priceInCents: 1000,
      apiEnabled: true,
      automaticModeEnabled: true,
      allowOwnBot: true,
      maxMonitors: 5,
      maxMonitorSources: 5,
      maxZapiSendsPerDay: 10,
      maxActiveBots: 5,
    };
    const plan = await prisma.plan.upsert({
      where: { tier_billingCycle: { tier: 'PRO', billingCycle: 'MONTHLY' } },
      update: planData,
      create: { tier: 'PRO', billingCycle: 'MONTHLY', ...planData },
    });
    planId = plan.id;
    categoryId = (await prisma.category.create({ data: { name: `sec-${randomUUID()}` } })).id;

    app = await startApp('production');
    alice = await createActor('alice');
    bob = await createActor('bob');
    admin = await createActor('admin', 'ADMIN');
  });

  afterAll(async () => {
    await stopApp(app);
    redis?.disconnect();
    await sql?.end();
    await prisma?.$disconnect();
  });

  // ---------------------------------------------------------------------------------------------------------------
  describe('sem autenticação', () => {
    let routes: { method: Method; path: string }[];

    beforeAll(async () => {
      // O mapa de rotas vem do Swagger da própria API (só existe fora de produção).
      const docsApp = await startApp('test');
      try {
        const { body } = await request(docsApp.url).get('/docs-json').expect(200);
        routes = Object.entries<object>(body.paths).flatMap(([path, operations]) =>
          Object.keys(operations).map((method) => ({ method: method as Method, path })),
        );
      } finally {
        await stopApp(docsApp);
      }
    });

    it('toda rota não pública responde 401 sem sessão e sem chave, sem alterar nada', async () => {
      expect(routes.length).toBeGreaterThan(150);
      await resetThrottle();
      const before = await fingerprint();
      const open: string[] = [];
      for (const { method, path } of routes) {
        if (PUBLIC_ROUTES.has(`${method} ${path}`)) continue;
        const url = path.replace(/\{[^}]+\}/g, NONE_ID);
        const res = await http()[method](url).send({});
        // Chat desligado responderia 404, mas aqui está ligado: nada além de 401 vale.
        if (res.status !== 401) open.push(`${method} ${path} -> ${res.status}`);
      }
      expect(open).toEqual([]);
      expect(await fingerprint()).toEqual(before);
    });

    it('/docs não existe em produção', async () => {
      await http().get('/docs').expect(404);
      await http().get('/docs-json').expect(404);
    });

    it('cookie adulterado, JWT forjado e sessão encerrada são recusados', async () => {
      const claims = { sub: alice.id, email: alice.email, role: 'ADMIN', name: 'x' };
      const forged = [
        `access_token=${alice.cookie.slice('access_token='.length, -6)}AAAAAA`,
        `access_token=${sign(claims, APP_SECRETS.JWT_SECRET)}`,
        `access_token=${sign(claims, 'outro-segredo-qualquer-0123456789')}`,
        `access_token=${sign(claims, null, { algorithm: 'none' })}`,
      ];
      for (const cookie of forged) {
        await refused(() => http().get('/api/v1/users').set('Cookie', cookie), [401]);
      }
      const temp = await createActor('logout');
      await ok(temp, 'get', '/auth/me');
      await ok(temp, 'post', '/auth/logout');
      await refused(() => call(temp, 'get', '/auth/me'), [401]);
      await refused(() => call(temp, 'put', '/auth/profile', { bio: 'depois' }), [401]);
    });

    it('login e /auth/me não devolvem hash de senha nem segredo 2FA; cookie é HttpOnly, Secure, Strict', async () => {
      const res = await login(alice.email);
      const me = await ok(alice, 'get', '/auth/me');
      expect(res.text + me.text).not.toMatch(/"password"|twoFactorSecret|argon2/);
      expect(cookieOf(res)).toMatch(/HttpOnly/i);
      expect(cookieOf(res)).toMatch(/Secure/i);
      expect(cookieOf(res)).toMatch(/SameSite=Strict/i);
    });
  });

  // ---------------------------------------------------------------------------------------------------------------
  describe('usuário comum x rotas de admin', () => {
    const adminRoutes = (): Attack[] => {
      const product = { name: 'Produto x', description: 'd', categoryId };
      return [
        { method: 'get', path: '/users' },
        { method: 'patch', path: `/users/${alice.id}`, body: { isActive: false } },
        { method: 'patch', path: `/users/${bob.id}`, body: { role: 'ADMIN' } },
        { method: 'get', path: '/admin/customers' },
        { method: 'get', path: '/admin/customers/metrics' },
        { method: 'get', path: `/admin/customers/${alice.id}/analysis` },
        { method: 'get', path: '/admin/monitoring/ai' },
        { method: 'get', path: '/admin/monitoring/health' },
        { method: 'get', path: '/analytics/dashboard' },
        { method: 'get', path: '/automation/connections/admin' },
        { method: 'get', path: '/automation/posts/admin/logs' },
        { method: 'get', path: '/admin/bot-templates' },
        { method: 'post', path: '/admin/bot-templates', body: {} },
        { method: 'patch', path: `/admin/bot-templates/${NONE_ID}`, body: {} },
        { method: 'delete', path: `/admin/bot-templates/${NONE_ID}` },
        { method: 'get', path: '/admin/coupons' },
        { method: 'post', path: '/admin/coupons', body: {} },
        { method: 'patch', path: `/admin/coupons/${NONE_ID}`, body: {} },
        { method: 'delete', path: `/admin/coupons/${NONE_ID}` },
        { method: 'post', path: '/categories', body: { name: 'invasão' } },
        { method: 'put', path: `/categories/${categoryId}`, body: { name: 'invasão' } },
        { method: 'delete', path: `/categories/${categoryId}` },
        { method: 'post', path: '/status/notify', body: {} },
        { method: 'post', path: '/status/incidents', body: {} },
        { method: 'patch', path: `/status/incidents/${NONE_ID}/resolve`, body: {} },
        { method: 'post', path: '/legal/terms/notify', body: {} },
        { method: 'get', path: '/payments/admin/funnel' },
        { method: 'get', path: '/support/tickets/admin' },
        { method: 'patch', path: `/support/tickets/admin/${NONE_ID}`, body: { status: 'CLOSED' } },
        { method: 'post', path: '/products', body: product },
        { method: 'put', path: `/products/${NONE_ID}`, body: { name: 'x' } },
        { method: 'delete', path: `/products/${NONE_ID}` },
        { method: 'patch', path: `/products/${NONE_ID}/approve` },
        { method: 'patch', path: `/products/${NONE_ID}/reject` },
        { method: 'patch', path: `/products/${NONE_ID}/archive` },
      ];
    };

    it('todas respondem 403 ao usuário comum, sem alterar nada', async () => {
      for (const { method, path, body } of adminRoutes()) {
        await refused(() => call(bob, method, path, body), [403]);
      }
    });

    it('controle: o admin passa nas leituras', async () => {
      for (const { method, path } of adminRoutes().filter((r) => r.method === 'get')) {
        await ok(admin, method, path);
      }
    });

    it('admin rebaixado no banco perde o acesso na mesma sessão', async () => {
      const temp = await createActor('exadmin', 'ADMIN');
      await ok(temp, 'get', '/users');
      await prisma.user.update({ where: { id: temp.id }, data: { role: 'USER' } });
      await refused(() => call(temp, 'get', '/users'), [403]);
    });
  });

  // ---------------------------------------------------------------------------------------------------------------
  describe('IDOR: um usuário não alcança os recursos de outro', () => {
    const a: Record<string, string> = {};
    const b: Record<string, string> = {};
    let productId: string;
    let bobKey: string;

    const document = (layers: object[] = []) => ({
      version: 1,
      format: 'feed',
      width: 1080,
      height: 1080,
      layers,
    });
    const imageLayer = (uploadId: string) => ({
      id: 'img1',
      type: 'image',
      x: 0,
      y: 0,
      width: 100,
      height: 100,
      rotation: 0,
      opacity: 1,
      zIndex: 0,
      aiGenerated: false,
      uploadId,
    });

    // PNG 1x1
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
      'base64',
    );

    const seed = async (actor: Actor, ids: Record<string, string>) => {
      const userId = actor.id;
      const connection = async (label: string) =>
        (
          await ok(actor, 'post', '/automation/connections', {
            platform: 'WHATSAPP_ASSISTED',
            label,
          })
        ).body.id as string;
      ids.connection = await connection('canal');
      ids.connection2 = await connection('canal 2');
      ids.social = await connection('canal social');
      ids.zapi = (
        await prisma.socialConnection.create({
          data: { userId, platform: 'WHATSAPP_ZAPI', label: 'zapi', credential: 'x' },
        })
      ).id;
      await prisma.zapiConsent.create({ data: { userId, termsVersion: 1 } });
      ids.template = (
        await ok(actor, 'post', '/content-templates', {
          name: 'modelo',
          body: 'Oferta: {{nome}} {{link}}',
        })
      ).body.id;
      ids.signature = (
        await prisma.channelSignature.create({
          data: { userId, platform: 'TELEGRAM', body: 'rodapé' },
        })
      ).id;
      ids.list = (await ok(actor, 'post', '/channel-lists', { name: 'lista' })).body.id;
      await ok(actor, 'post', `/channel-lists/${ids.list}/items`, { connectionId: ids.connection });
      ids.link = (
        await prisma.affiliateLink.create({
          data: {
            userId,
            productId,
            marketplace: 'AMAZON',
            input: 'https://www.amazon.com.br/dp/B000000000',
            generatedUrl: `https://www.amazon.com.br/dp/B000000000?tag=${userId.slice(0, 8)}`,
          },
        })
      ).id;
      ids.campaign = (
        await prisma.campaign.create({
          data: {
            userId,
            name: 'campanha',
            templateId: ids.template,
            connectionId: ids.connection,
            intervalMinutes: 60,
            channels: { create: { connectionId: ids.connection } },
            products: { create: { productId } },
          },
        })
      ).id;
      const post = await prisma.salesPost.create({
        data: {
          userId,
          message: 'rascunho',
          targets: { create: { connectionId: ids.connection } },
        },
        include: { targets: true },
      });
      ids.post = post.id;
      ids.target = post.targets[0].id;
      const created = (await ok(actor, 'post', '/api-keys', { name: 'k', writeAccess: 'PUBLISH' }))
        .body;
      ids.apiKey = created.id;
      ids.rawKey = created.key;
      ids.notification = (
        await prisma.notification.create({
          data: { userId, type: 'sec', title: 't', message: 'm' },
        })
      ).id;
      ids.ticket = (
        await prisma.supportTicket.create({
          data: { userId, subject: 's', message: 'mensagem do chamado' },
        })
      ).id;
      ids.feedback = (
        await ok(actor, 'post', '/feedback', { productId, rating: 5, comment: 'bom' })
      ).body.id;
      ids.conversation = (
        await prisma.chatConversation.create({
          data: {
            userId,
            title: 'conversa',
            lastMessageAt: new Date(),
            messages: { create: { userId, role: 'USER', text: 'segredo da conversa' } },
          },
        })
      ).id;
      ids.action = (
        await prisma.chatPendingAction.create({
          data: {
            userId,
            conversationId: ids.conversation,
            tool: 'agendar_post',
            params: {},
            expiresAt: new Date(Date.now() + 3600_000),
          },
        })
      ).id;
      await resetThrottle();
      const upload = await http()
        .post('/api/v1/canvas/uploads')
        .set('Cookie', actor.cookie)
        .field('rightsConfirmed', 'true')
        .attach('file', png, 'a.png');
      expect(upload.status).toBe(201);
      ids.upload = upload.body.id;
      ids.design = (
        await ok(actor, 'post', '/canvas/designs', { name: 'arte', document: document() })
      ).body.id;
      ids.canvasTemplate = (
        await ok(actor, 'post', `/canvas/designs/${ids.design}/save-as-template`, {})
      ).body.id;
      ids.export = (
        await prisma.canvasExport.create({
          data: { userId, designId: ids.design, status: 'FAILED', errorCode: 'SEC' },
        })
      ).id;
      ids.monitor = (
        await prisma.offerMonitor.create({
          data: {
            userId,
            name: 'monitor',
            destinationConnectionId: ids.connection,
            intervalSeconds: 3600,
            windowStartHour: 8,
            windowEndHour: 20,
            sources: { create: { kind: 'PAGE_SCAN', url: 'https://ofertas.invalid/lista' } },
          },
        })
      ).id;
    };

    beforeAll(async () => {
      productId = (
        await prisma.product.create({
          data: { name: 'Produto', description: 'd', categoryId, status: 'APPROVED' },
        })
      ).id;
      await seed(alice, a);
      await seed(bob, b);
      bobKey = b.rawKey;
    });

    /** Ataques por id. A ordem importa no controle do dono: apagamentos por último. */
    const attacks = (): Attack[] => [
      { method: 'get', path: `/campaigns/${a.campaign}` },
      { method: 'get', path: `/analytics/campaigns/${a.campaign}` },
      { method: 'put', path: `/campaigns/${a.campaign}`, body: { name: 'tomada' } },
      { method: 'patch', path: `/campaigns/${a.campaign}/activate`, control: false },
      { method: 'patch', path: `/campaigns/${a.campaign}/pause`, control: false },
      { method: 'post', path: `/campaigns/${a.campaign}/run-once`, control: false },
      { method: 'get', path: `/automation/posts/${a.post}` },
      { method: 'patch', path: `/automation/posts/${a.post}/approve`, control: false },
      {
        method: 'post',
        path: `/automation/posts/${a.post}/targets/${a.target}/confirm-sent`,
        control: false,
      },
      { method: 'patch', path: `/automation/posts/${a.post}/reject` },
      { method: 'post', path: `/automation/bots/${a.connection}/test` },
      { method: 'put', path: `/automation/connections/${a.connection}`, body: { label: 'tomada' } },
      { method: 'get', path: `/channel-lists/${a.list}` },
      { method: 'patch', path: `/channel-lists/${a.list}`, body: { name: 'tomada' } },
      {
        method: 'post',
        path: `/channel-lists/${a.list}/items`,
        body: { connectionId: b.connection },
        control: false,
      },
      { method: 'put', path: `/channel-signatures/${a.signature}`, body: { body: 'tomada' } },
      { method: 'put', path: `/content-templates/${a.template}`, body: { name: 'tomada' } },
      { method: 'patch', path: `/notifications/${a.notification}/read` },
      {
        method: 'patch',
        path: `/feedback/${a.feedback}`,
        body: { productId, rating: 1, comment: 'tomado' },
      },
      { method: 'get', path: `/chatbot/conversations/${a.conversation}/messages` },
      { method: 'get', path: `/chatbot/actions/${a.action}` },
      { method: 'post', path: `/chatbot/actions/${a.action}/confirm`, control: false },
      { method: 'post', path: `/chatbot/actions/${a.action}/undo`, control: false },
      { method: 'post', path: `/chatbot/actions/${a.action}/cancel` },
      { method: 'get', path: `/canvas/designs/${a.design}` },
      { method: 'patch', path: `/canvas/designs/${a.design}`, body: { name: 'tomada' } },
      { method: 'post', path: `/canvas/designs/${a.design}/duplicate` },
      { method: 'post', path: `/canvas/designs/${a.design}/export`, control: false },
      { method: 'post', path: `/canvas/designs/${a.design}/save-as-template`, body: {} },
      { method: 'get', path: `/canvas/exports/${a.export}` },
      { method: 'get', path: `/canvas/uploads/${a.upload}/url` },
      { method: 'post', path: `/canvas/templates/${a.canvasTemplate}/use`, body: { productId } },
      { method: 'get', path: `/monitors/${a.monitor}` },
      { method: 'get', path: `/monitors/${a.monitor}/dashboard` },
      { method: 'post', path: `/monitors/${a.monitor}/resume`, control: false },
      { method: 'post', path: `/monitors/${a.monitor}/pause` },
      { method: 'delete', path: `/monitors/${a.monitor}` },
      { method: 'delete', path: `/api-keys/${a.apiKey}` },
      { method: 'delete', path: `/feedback/${a.feedback}` },
      { method: 'delete', path: `/chatbot/conversations/${a.conversation}` },
      { method: 'delete', path: `/canvas/templates/${a.canvasTemplate}` },
      { method: 'delete', path: `/canvas/designs/${a.design}` },
      { method: 'delete', path: `/canvas/uploads/${a.upload}` },
      { method: 'delete', path: `/channel-lists/${a.list}/items/${a.connection}` },
      { method: 'delete', path: `/channel-lists/${a.list}` },
      { method: 'delete', path: `/channel-signatures/${a.signature}` },
      { method: 'delete', path: `/zapi/connections/${a.zapi}`, control: false },
      { method: 'delete', path: `/social-connections/${a.social}` },
      { method: 'delete', path: `/automation/connections/${a.connection2}` },
      { method: 'delete', path: `/content-templates/${a.template}` },
    ];

    /** Ataques por referência: a rota é do atacante, o id no corpo é da vítima. */
    const references = (): [string, Attack][] => {
      const campaign = {
        name: 'c',
        intervalMinutes: 60,
        productIds: [productId],
        templateId: b.template,
        connectionId: b.connection,
      };
      const signature = { body: 'r', connectionId: a.connection };
      const post = { message: 'm', connectionIds: [b.connection] };
      const monitor = {
        name: 'm',
        destinationConnectionId: a.connection,
        intervalSeconds: 3600,
        windowStartHour: 8,
        windowEndHour: 20,
        acceptedRisk: true,
        sources: [{ kind: 'PAGE_SCAN', url: 'https://ofertas.invalid/lista' }],
      };
      const at = (method: Method, path: string, body: object): Attack => ({ method, path, body });
      return [
        [
          'campanha com modelo alheio',
          at('post', '/campaigns', { ...campaign, templateId: a.template }),
        ],
        [
          'campanha com canal alheio',
          at('post', '/campaigns', { ...campaign, connectionId: a.connection }),
        ],
        [
          'campanha com lista alheia',
          at('post', '/campaigns', { ...campaign, channelListId: a.list }),
        ],
        [
          'campanha própria recebe canal alheio',
          at('put', `/campaigns/${b.campaign}`, { connectionIds: [a.connection] }),
        ],
        [
          'lista própria recebe canal alheio',
          at('post', `/channel-lists/${b.list}/items`, { connectionId: a.connection }),
        ],
        ['assinatura em canal alheio', at('post', '/channel-signatures', signature)],
        [
          'prévia de modelo alheio',
          // Por `connectionId`: a rota recusa `platform` com 400 (sem decorador no DTO).
          at('post', '/content-templates/preview', {
            templateId: a.template,
            connectionId: b.connection,
          }),
        ],
        [
          'prévia com link alheio',
          at('post', '/content-templates/preview', {
            templateId: b.template,
            affiliateLinkId: a.link,
            connectionId: b.connection,
          }),
        ],
        [
          'post em canal alheio',
          at('post', '/automation/posts', { ...post, connectionIds: [a.connection] }),
        ],
        [
          'post com link alheio',
          at('post', '/automation/posts', { ...post, affiliateLinkId: a.link }),
        ],
        ['monitor para canal alheio', at('post', '/monitors', monitor)],
        [
          'bot pronto em canal alheio',
          at('post', `/bots/templates/${b.botTemplate}/activate`, { connectionId: a.connection }),
        ],
        [
          'arte com imagem alheia',
          at('post', '/canvas/designs', { name: 'n', document: document([imageLayer(a.upload)]) }),
        ],
        [
          'arte própria recebe imagem alheia',
          at('patch', `/canvas/designs/${b.design}`, {
            document: document([imageLayer(a.upload)]),
          }),
        ],
      ];
    };

    it('ataques por id: 403/404 e nada muda', async () => {
      const leaked: string[] = [];
      for (const { method, path, body } of attacks()) {
        try {
          await refused(() => call(bob, method, path, body), [403, 404]);
        } catch (error) {
          leaked.push((error as Error).message.slice(0, 1500));
        }
      }
      expect(leaked).toEqual([]);
    });

    it('ataques por referência no corpo: 403/404 e nada muda', async () => {
      b.botTemplate = (
        await prisma.botTemplate.create({
          data: {
            name: 'pronto',
            description: 'd',
            body: 'Oferta {{link}}',
            categoryIds: [categoryId],
            platforms: ['WHATSAPP_ASSISTED'],
            minTier: 'PRO',
            intervalMinutes: 60,
            createdById: admin.id,
          },
        })
      ).id;
      const leaked: string[] = [];
      for (const [name, { method, path, body }] of references()) {
        try {
          await refused(() => call(bob, method, path, body), [403, 404]);
        } catch (error) {
          leaked.push(`${name}: ${(error as Error).message.slice(0, 1500)}`);
        }
      }
      expect(leaked).toEqual([]);
    });

    it('listagens do atacante não trazem ids nem texto da vítima, mesmo pedindo por userId', async () => {
      const lists = [
        '/campaigns',
        '/automation/posts',
        '/automation/connections',
        '/automation/bots/logs',
        '/automation/bots/summary',
        '/social-connections',
        '/channel-lists',
        '/channel-signatures',
        '/content-templates',
        '/affiliate-links',
        '/api-keys',
        '/notifications',
        '/support/tickets',
        '/chatbot/conversations',
        '/canvas/designs',
        '/canvas/templates',
        '/monitors',
        '/zapi/connections',
        '/analytics/stats',
        '/analytics/affiliate-links',
        '/analytics/campaigns',
        '/analytics/bots',
        `/analytics/bots/${a.connection}`,
        '/activity/me',
      ];
      const owned = [
        'campaign',
        'post',
        'connection',
        'social',
        'zapi',
        'template',
        'signature',
        'list',
        'link',
        'apiKey',
        'notification',
        'ticket',
        'conversation',
        'design',
        'canvasTemplate',
        'monitor',
      ].map((key) => a[key]);
      const leaks: string[] = [];
      for (const path of lists) {
        for (const query of ['', `?userId=${alice.id}`]) {
          await resetThrottle();
          const res = await call(bob, 'get', `${path}${query}`);
          // O id pedido pelo próprio atacante pode ecoar; recurso da vítima nunca.
          const found = owned.filter((id) => res.text.includes(id) && !path.includes(id));
          if (found.length || res.text.includes('segredo da conversa')) {
            leaks.push(`${path}${query}: ${found.join(',')}`);
          }
          expect(res.status).toBeLessThan(500);
        }
      }
      expect(leaks).toEqual([]);
    });

    it('API por chave: o atacante não lê nem usa recurso da vítima', async () => {
      const withKey = (method: Method, path: string, body?: object) => {
        const req = http()[method](`/api/v1/public-api${path}`).set('X-API-Key', bobKey);
        return body ? req.send(body) : req;
      };
      for (const path of ['/channels', '/analytics/affiliate-links', '/products']) {
        await resetThrottle();
        const res = await withKey('get', path);
        expect(res.status).toBe(200);
        for (const id of [a.connection, a.link]) {
          expect(res.text).not.toContain(id);
        }
      }
      for (const body of [
        { message: 'm', affiliateLinkId: a.link, connectionIds: [b.connection] },
        { message: 'm', affiliateLinkId: b.link, connectionIds: [a.connection] },
      ]) {
        await refused(() => withKey('post', '/posts/drafts', body), [403, 404]);
        await refused(() => withKey('post', '/posts', body), [403, 404]);
      }
    });

    it('controle: a dona usa as mesmas rotas (os ids e caminhos atacados existem)', async () => {
      const broken: string[] = [];
      for (const { method, path, body, control } of attacks()) {
        if (control === false) continue;
        await resetThrottle();
        const res = await call(alice, method, path, body);
        if ([401, 403, 404].includes(res.status) || res.status >= 500) {
          broken.push(`${method} ${path} -> ${res.status} ${res.text.slice(0, 200)}`);
        }
      }
      expect(broken).toEqual([]);
    });
  });

  // ---------------------------------------------------------------------------------------------------------------
  describe('imageUrl de post: só https', () => {
    let connectionId: string;
    let user: Actor;

    beforeAll(async () => {
      user = await createActor('image');
      connectionId = (
        await ok(user, 'post', '/automation/connections', {
          platform: 'WHATSAPP_ASSISTED',
          label: 'c',
        })
      ).body.id;
    });

    it.each([
      'http://example.com/a.png',
      'javascript:alert(1)',
      'data:image/png;base64,AAAA',
      'file:///etc/passwd',
      'ftp://example.com/a.png',
      '//example.com/a.png',
      'example.com/a.png',
    ])('recusa %s', async (imageUrl) => {
      const body = { message: 'm', connectionIds: [connectionId], imageUrl };
      const res = await refused(() => call(user, 'post', '/automation/posts', body), [400]);
      expect(res.text).toContain('imageUrl');
    });

    it('controle: https passa', async () => {
      await ok(user, 'post', '/automation/posts', {
        message: 'm',
        connectionIds: [connectionId],
        imageUrl: 'https://example.com/a.png',
      });
      await new Promise((r) => setTimeout(r, 1500)); // o envio assistido roda na fila
    });
  });

  // ---------------------------------------------------------------------------------------------------------------
  describe('DTOs recusam campos a mais', () => {
    let user: Actor;

    beforeAll(async () => {
      user = await createActor('dto');
    });

    it('role no cadastro', async () => {
      const email = `novo-${randomUUID()}@example.test`;
      const body = { name: 'Novo', email, password: PASSWORD };
      await refused(() => call(null, 'post', '/auth/register', { ...body, role: 'ADMIN' }), [400]);
      await ok(null, 'post', '/auth/register', body);
      const created = await prisma.user.findUnique({ where: { email } });
      expect(created.role).toBe('USER');
    });

    it('userId, role, status e afins nas rotas de escrita', async () => {
      const product = await prisma.product.create({
        data: { name: 'P2', description: 'd', categoryId, status: 'APPROVED' },
      });
      const connectionId = (
        await ok(user, 'post', '/automation/connections', {
          platform: 'WHATSAPP_ASSISTED',
          label: 'c',
        })
      ).body.id;
      const cases: [Method, string, object, object][] = [
        ['put', '/auth/profile', { bio: 'oi' }, { userId: alice.id }],
        ['put', '/auth/profile', { bio: 'oi' }, { role: 'ADMIN' }],
        ['post', '/api-keys', { name: 'k' }, { userId: alice.id }],
        ['post', '/content-templates', { name: 'n', body: '{{link}}' }, { userId: alice.id }],
        ['post', '/channel-lists', { name: 'n' }, { userId: alice.id }],
        [
          'post',
          '/support/tickets',
          { subject: 's', message: 'mensagem longa' },
          { userId: alice.id },
        ],
        [
          'post',
          '/support/tickets',
          { subject: 's', message: 'mensagem longa' },
          { status: 'CLOSED' },
        ],
        [
          'post',
          '/feedback',
          { productId: product.id, rating: 4, comment: 'c' },
          { userId: alice.id },
        ],
        [
          'post',
          '/automation/posts',
          { message: 'm', connectionIds: [connectionId] },
          { userId: alice.id },
        ],
        [
          'post',
          '/automation/posts',
          { message: 'm', connectionIds: [connectionId] },
          { status: 'SENT' },
        ],
        [
          'post',
          '/canvas/designs',
          {
            name: 'a',
            document: { version: 1, format: 'feed', width: 1080, height: 1080, layers: [] },
          },
          { userId: alice.id },
        ],
        [
          'post',
          '/products/suggest',
          { name: 'sugestão', description: 'd', categoryId },
          { status: 'APPROVED' },
        ],
        [
          'post',
          '/products/suggest',
          { name: 'sugestão 2', description: 'd', categoryId },
          { suggestedByUserId: alice.id },
        ],
      ];
      for (const [method, path, valid, extra] of cases) {
        const field = Object.keys(extra)[0];
        const res = await refused(() => call(user, method, path, { ...valid, ...extra }), [400]);
        expect({ path, field, named: res.text.includes(field) }).toEqual({
          path,
          field,
          named: true,
        });
      }
      // Controle: sem o campo a mais, o mesmo corpo é aceito (o 400 era do campo).
      const seen = new Set<string>();
      for (const [method, path, valid] of cases) {
        if (seen.has(path)) continue;
        seen.add(path);
        await ok(user, method, path, valid);
      }
      await new Promise((r) => setTimeout(r, 1500));
    });

    it('valor no checkout e e-mail/senha no PATCH de admin', async () => {
      for (const extra of [{ amount: 1 }, { priceInCents: 1 }, { userId: alice.id }]) {
        await refused(() => call(user, 'post', '/payments/checkout', { planId, ...extra }), [400]);
        await refused(
          () =>
            call(user, 'post', '/payments/publication-pack/checkout', {
              offerId: 'pack_250_1m',
              ...extra,
            }),
          [400],
        );
      }
      for (const body of [{ email: 'x@example.test' }, { password: PASSWORD }]) {
        await refused(() => call(admin, 'patch', `/users/${user.id}`, body), [400]);
      }
      const { key } = (await ok(user, 'post', '/api-keys', { name: 'p', writeAccess: 'PUBLISH' }))
        .body;
      const res = await refused(
        () =>
          http()
            .post('/api/v1/public-api/posts')
            .set('X-API-Key', key)
            .send({
              message: 'm',
              affiliateLinkId: randomUUID(),
              connectionIds: [randomUUID()],
              imageUrl: 'https://example.com/a.png',
            }),
        [400],
      );
      expect(res.text).toContain('imageUrl');
    });
  });

  // ---------------------------------------------------------------------------------------------------------------
  describe('2FA ligado', () => {
    let user: Actor;
    let totpSecret: string;

    beforeAll(async () => {
      user = await createActor('2fa');
      const setup = await ok(user, 'post', '/auth/2fa/setup');
      totpSecret = new URL(setup.body.otpauthUrl).searchParams.get('secret');
      await ok(user, 'post', '/auth/2fa/enable', { code: await generate({ secret: totpSecret }) });
    });

    it('setup de novo é recusado e o segredo não muda', async () => {
      await refused(() => call(user, 'post', '/auth/2fa/setup'), [400]);
    });

    it('desligar com senha errada é recusado', async () => {
      await refused(() => call(user, 'post', '/auth/2fa/disable', { password: 'errada' }), [401]);
    });

    it('senha certa não abre sessão, e o token pendente não serve de cookie', async () => {
      await resetThrottle();
      const before = await prisma.session.count({ where: { userId: user.id } });
      const res = await login(user.email);
      expect(res.body.requires2FA).toBe(true);
      expect(cookieOf(res)).toBeUndefined();
      expect(await prisma.session.count({ where: { userId: user.id } })).toBe(before);
      await refused(
        () => http().get('/api/v1/auth/me').set('Cookie', `access_token=${res.body.pendingToken}`),
        [401],
      );
    });
  });

  // ---------------------------------------------------------------------------------------------------------------
  describe('conta desativada', () => {
    const keyFor = async (actor: Actor) =>
      (await ok(actor, 'post', '/api-keys', { name: 'k' })).body.key as string;
    const withKey = (key: string) => () =>
      http().get('/api/v1/public-api/products').set('X-API-Key', key);

    const assertLockedOut = async (actor: Actor, key: string) => {
      await refused(
        () => http().post('/api/v1/auth/login').send({ email: actor.email, password: PASSWORD }),
        [401],
      );
      await refused(() => call(actor, 'get', '/auth/me'), [401]);
      await refused(() => call(actor, 'put', '/auth/profile', { bio: 'x' }), [401]);
      await refused(() => call(actor, 'post', '/api-keys', { name: 'outra' }), [401]);
      await refused(withKey(key), [401]);
    };

    it('pelo admin: login, cookie antigo e chave de API param', async () => {
      const user = await createActor('off-admin');
      const key = await keyFor(user);
      await ok(user, 'get', '/auth/me');
      expect((await withKey(key)()).status).toBe(200);

      await ok(admin, 'patch', `/users/${user.id}`, { isActive: false });
      await assertLockedOut(user, key);

      await resetThrottle();
      await http().post('/api/v1/auth/forgot-password').send({ email: user.email }).expect(200);
      await new Promise((r) => setTimeout(r, 1000));
      expect(await prisma.passwordResetToken.count({ where: { userId: user.id } })).toBe(0);
    });

    it('só pelo flag no banco (sessão e chave continuam gravadas): também param', async () => {
      const user = await createActor('off-flag');
      const key = await keyFor(user);
      await prisma.user.update({ where: { id: user.id }, data: { isActive: false } });
      await assertLockedOut(user, key);
    });

    it('2FA pendente de conta desativada não vira sessão', async () => {
      const user = await createActor('off-2fa');
      const setup = await ok(user, 'post', '/auth/2fa/setup');
      const totp = new URL(setup.body.otpauthUrl).searchParams.get('secret');
      await ok(user, 'post', '/auth/2fa/enable', { code: await generate({ secret: totp }) });
      const { body } = await login(user.email);
      await prisma.user.update({ where: { id: user.id }, data: { isActive: false } });
      const code = await generate({ secret: totp });
      await refused(
        () => http().post('/api/v1/auth/2fa/login').send({ pendingToken: body.pendingToken, code }),
        [401],
      );
    });
  });

  // ---------------------------------------------------------------------------------------------------------------
  describe('limite de tentativas (429)', () => {
    let user: Actor;
    let attempt = 0;

    beforeAll(async () => {
      user = await createActor('limit');
    });

    // IP forjado a cada chamada: sem proxy confiável, não pode zerar o limite.
    const spoofed = (path: string, body: object, cookie?: string) => {
      const ip = `203.0.113.${(attempt++ % 250) + 1}`;
      const req = http()
        .post(`/api/v1${path}`)
        .set('X-Forwarded-For', ip)
        .set('x-sil-client-ip', ip);
      if (cookie) req.set('Cookie', cookie);
      return req.send(body);
    };

    const exhaust = async (send: () => request.Test) => {
      await resetThrottle();
      for (let i = 0; i < 5; i++) expect((await send()).status).not.toBe(429);
    };

    it('login: 6ª tentativa é 429 mesmo com a senha certa, sem sessão nova', async () => {
      await exhaust(() => spoofed('/auth/login', { email: user.email, password: 'errada-000000' }));
      const before = await fingerprint();
      const res = await spoofed('/auth/login', { email: user.email, password: PASSWORD });
      expect(res.status).toBe(429);
      expect(await fingerprint()).toEqual(before);
    });

    it('login: 10 senhas erradas travam a conta mesmo com o limite por minuto zerado', async () => {
      const victim = await createActor('lock');
      for (let i = 0; i < 10; i++) {
        await resetThrottle();
        await spoofed('/auth/login', { email: victim.email, password: 'errada-000000' }).expect(
          401,
        );
      }
      await refused(
        () => spoofed('/auth/login', { email: victim.email, password: PASSWORD }),
        [429],
      );
    });

    it('2fa/login: 6ª tentativa é 429 mesmo com o código certo', async () => {
      const two = await createActor('limit-2fa');
      const setup = await ok(two, 'post', '/auth/2fa/setup');
      const totp = new URL(setup.body.otpauthUrl).searchParams.get('secret');
      await ok(two, 'post', '/auth/2fa/enable', { code: await generate({ secret: totp }) });
      const { body } = await login(two.email);
      const pendingToken = body.pendingToken;
      await exhaust(() => spoofed('/auth/2fa/login', { pendingToken, code: '00000x' }));
      const before = await fingerprint();
      const code = await generate({ secret: totp });
      expect((await spoofed('/auth/2fa/login', { pendingToken, code })).status).toBe(429);
      expect(await fingerprint()).toEqual(before);
    });

    it.each([
      ['/auth/register', { email: 'x' }, false],
      ['/auth/forgot-password', { email: 'ninguem@example.test' }, false],
      ['/auth/reset-password', { token: 'x', password: 'senha-nova-123' }, false],
      ['/auth/oauth/confirm-link', { token: 'x' }, false],
      ['/auth/2fa/enable', { code: '000000' }, true],
      ['/auth/2fa/disable', { password: 'errada' }, true],
      ['/auth/change-password', { currentPassword: 'errada', newPassword: 'senha-nova-123' }, true],
    ])('%s: 6ª tentativa é 429', async (path, body, needsSession) => {
      const send = () => spoofed(path, body, needsSession ? user.cookie : undefined);
      await exhaust(send);
      expect((await send()).status).toBe(429);
    });
  });

  // ---------------------------------------------------------------------------------------------------------------
  describe('cabeçalhos e CORS', () => {
    it.each(['/api/v1/status/live', '/api/v1/auth/me'])(
      'cabeçalhos de segurança em %s',
      async (path) => {
        await resetThrottle();
        const { headers } = await http().get(path);
        expect(headers['content-security-policy']).toContain("default-src 'none'");
        expect(headers['content-security-policy']).toContain("frame-ancestors 'none'");
        expect(headers['x-content-type-options']).toBe('nosniff');
        expect(headers['x-frame-options']).toBeDefined();
        expect(headers['strict-transport-security']).toContain('max-age=');
        expect(headers['referrer-policy']).toBe('no-referrer');
        expect(headers['x-powered-by']).toBeUndefined();
      },
    );

    it.each([EVIL, 'null', 'http://localhost:3000.evil.example', 'http://localhost:3001'])(
      'origem %s não é liberada',
      async (origin) => {
        await resetThrottle();
        const simple = await http()
          .get('/api/v1/auth/me')
          .set('Origin', origin)
          .set('Cookie', alice.cookie);
        const preflight = await http()
          .options('/api/v1/auth/profile')
          .set('Origin', origin)
          .set('Access-Control-Request-Method', 'PUT');
        for (const res of [simple, preflight]) {
          const allowed = res.headers['access-control-allow-origin'];
          expect([undefined, FRONTEND]).toContain(allowed);
        }
      },
    );

    it('controle: a origem do front é liberada com credenciais', async () => {
      await resetThrottle();
      const res = await http().get('/api/v1/status/live').set('Origin', FRONTEND);
      expect(res.headers['access-control-allow-origin']).toBe(FRONTEND);
      expect(res.headers['access-control-allow-credentials']).toBe('true');
    });
  });

  // ---------------------------------------------------------------------------------------------------------------
  describe('webhooks com assinatura inválida', () => {
    const notify = (xSignature: string | undefined, dataId = '123456', type = 'payment') => {
      const req = http()
        .post(`/api/v1/payments/webhooks/mercadopago?data.id=${dataId}&type=${type}`)
        .set('x-request-id', 'req-1');
      if (xSignature) req.set('x-signature', xSignature);
      return req.send({ type, data: { id: dataId } });
    };
    const signed = (dataId: string, key: string, ts = Math.floor(Date.now() / 1000)) => {
      const v1 = createHmac('sha256', key)
        .update(`id:${dataId};request-id:req-1;ts:${ts};`)
        .digest('hex');
      return `ts=${ts},v1=${v1}`;
    };
    const mp = () => APP_SECRETS.MERCADOPAGO_WEBHOOK_SECRET;

    it('Mercado Pago: assinatura errada, de outro pagamento, vencida ou ausente', async () => {
      await refused(() => notify(signed('123456', 'segredo-errado')), [401]);
      await refused(() => notify(signed('999999', mp())), [401]);
      await refused(
        () => notify(signed('123456', mp(), Math.floor(Date.now() / 1000) - 2 * 86_400)),
        [401],
      );
      await refused(() => notify('ts=1,v1=zz'), [401]);
      await refused(() => notify(undefined), [400]);
    });

    it('controle: assinatura certa em tópico ignorado é aceita', async () => {
      const res = await notify(signed('123456', mp()), '123456', 'chargebacks');
      expect(res.status).toBe(200);
    });

    it('Discord e Telegram', async () => {
      await refused(
        () =>
          http()
            .post('/api/v1/discord-bot/interactions')
            .set('x-signature-ed25519', 'ab'.repeat(64))
            .set('x-signature-timestamp', '1')
            .send({ type: 1 }),
        [401],
      );
      await refused(
        () =>
          http()
            .post('/api/v1/telegram-bot/webhook')
            .set('x-telegram-bot-api-secret-token', 'errado')
            .send({ update_id: 1 }),
        [403],
      );
    });

    it('arquivos do canvas sem URL assinada', async () => {
      for (const path of ['uploads', 'exports']) {
        await refused(() => http().get(`/api/v1/canvas/${path}/${NONE_ID}/file`), [403, 404]);
      }
    });
  });
});
