/**
 * E2E do fluxo comercial: pagamento (webhook Stripe assinado) -> API de afiliados (Shopee) gera o link ->
 * texto e imagem -> bot do Telegram publica no grupo.
 *
 * Roda o app de verdade (AppModule, Postgres e Redis reais, guards, filtros, criptografia, fila mockada em
 * test/__mocks__). O que é SIMULADO é só a resposta HTTP dos serviços de terceiros, por host, em `global.fetch`:
 * as URLs de Shopee, Awin e Telegram são fixas no código, então não há como apontá-las para um servidor local.
 * Qualquer outro host faz o teste falhar (a rede real nunca é tocada). A chave da Stripe e o segredo do webhook são
 * descartáveis: a assinatura é gerada e verificada localmente (`constructEvent`), sem chamar a Stripe.
 *
 * Só roda com E2E_FLUXO=1 e contra o Postgres/Redis descartáveis (podman) em 127.0.0.1:55432 e :56379:
 *   podman run -d --name sil-e2e-pg -p 127.0.0.1:55432:5432 -e POSTGRES_USER=e2e -e POSTGRES_PASSWORD=e2e_local_only \
 *     -e POSTGRES_DB=sil_e2e postgres:16-alpine
 *   podman run -d --name sil-e2e-redis -p 127.0.0.1:56379:6379 redis:7-alpine
 *   DATABASE_URL=... prisma migrate deploy && ts-node prisma/seed.ts
 *   E2E_FLUXO=1 jest --config ./test/jest-e2e.json test/fluxo-pagamento-afiliado-bots --runInBand --forceExit
 */
import { ForbiddenException, INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import { createHash, randomUUID } from 'crypto';
import Stripe from 'stripe';
import request from 'supertest';
import { SalesPostDispatchQueueService } from '../src/modules/automation/queue/sales-post-dispatch-queue.service';
import { RetryableDispatchError } from '../src/modules/automation/retryable-dispatch.error';
import { SalesPostsService } from '../src/modules/automation/sales-posts.service';
import { SocialConnectionsService } from '../src/modules/automation/social-connections.service';
import { CredentialCryptoService } from '../src/modules/shared/crypto/credential-crypto.service';
import { AffiliateLinksService } from '../src/modules/affiliate-links/affiliate-links.service';
import { ContentTemplatesService } from '../src/modules/content/content-templates.service';
import { MarketplaceTagsService } from '../src/modules/marketplace/marketplace-tags.service';
import { PlanAccessService } from '../src/modules/shared/plan-access/plan-access.service';
import { PrismaService } from '../src/modules/shared/prisma/prisma.service';

const ENABLED = process.env.E2E_FLUXO === '1';
const WEBHOOK_SECRET = 'whsec_e2e_local_only';
const JWT_SECRET = 'e2e-jwt-secret-with-more-than-32-characters';
const SHOPEE_SECRET = 'e2e-shopee-secret';
const SHOPEE_APP_ID = 'e2e-shopee-app';
const FAKE_BOT_TOKEN_MARK = 'E2E_FAKE_TOKEN';

Object.assign(process.env, {
  NODE_ENV: 'test',
  DATABASE_URL: 'postgresql://e2e:e2e_local_only@127.0.0.1:55432/sil_e2e',
  REDIS_URL: 'redis://127.0.0.1:56379',
  JWT_SECRET,
  CREDENTIAL_ENCRYPTION_KEY: 'e2e-credential-key-not-a-secret',
  STRIPE_SECRET_KEY: 'sk_test_e2e_local_only',
  STRIPE_WEBHOOK_SECRET: WEBHOOK_SECRET,
  SHOPEE_AFFILIATE_APP_ID: SHOPEE_APP_ID,
  SHOPEE_AFFILIATE_SECRET: SHOPEE_SECRET,
  FRONTEND_URL: 'http://localhost:3000',
  API_BASE_URL: 'http://localhost:3001',
});

// ---------------------------------------------------------------------------------------------------------
// Serviços de terceiros simulados (só a resposta HTTP)
// ---------------------------------------------------------------------------------------------------------
interface Reply {
  status?: number;
  json?: unknown;
  text?: string;
  fail?: 'timeout' | 'network';
}
interface Call {
  host: string;
  method: string;
  body: Record<string, unknown>;
  rawBody: string;
  authorization?: string;
}

const calls: Call[] = [];
const happyShopee = (query: string): Reply =>
  query.includes('productOfferV2')
    ? {
        json: {
          data: {
            productOfferV2: {
              nodes: [
                {
                  productName: 'Fone Bluetooth E2E',
                  price: '89.90',
                  imageUrl: 'https://cf.shopee.com.br/file/e2e-imagem',
                  offerLink: 'https://shope.ee/e2e-oferta',
                },
              ],
            },
          },
        },
      }
    : { json: { data: { generateShortLink: { shortLink: 'https://s.shopee.com.br/e2eLink' } } } };
const happyTelegram = (): Reply => ({ json: { ok: true, result: { message_id: 42 } } });

let shopeeScript: (query: string) => Reply = happyShopee;
let awinScript: (path: string, body: Record<string, unknown>) => Reply = () => ({
  json: { url: 'https://www.awin1.com/cread.php?e2e=1' },
});
let telegramScript: (method: string, body: Record<string, unknown>) => Reply = happyTelegram;

function installFakeFetch() {
  jest.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const href = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const url = new URL(href);
    const rawBody = typeof init?.body === 'string' ? init.body : '';
    const headers = new Headers(init?.headers);
    const body = rawBody ? (JSON.parse(rawBody) as Record<string, unknown>) : {};
    calls.push({
      host: url.hostname,
      method: url.pathname.split('/').pop() ?? '',
      body,
      rawBody,
      authorization: headers.get('authorization') ?? undefined,
    });

    let reply: Reply;
    if (url.hostname === 'open-api.affiliate.shopee.com.br') {
      reply = shopeeScript(String(body.query ?? ''));
    } else if (url.hostname === 'api.awin.com') {
      reply = awinScript(url.pathname, body);
    } else if (url.hostname === 'api.telegram.org') {
      reply = telegramScript(url.pathname.split('/').pop() ?? '', body);
    } else {
      throw new Error(`fetch inesperado: o teste fecha a rede (${url.hostname})`);
    }

    if (reply.fail === 'timeout') {
      throw Object.assign(new Error('The operation was aborted due to timeout'), {
        name: 'TimeoutError',
      });
    }
    if (reply.fail === 'network') {
      throw new TypeError('fetch failed');
    }
    return new Response(reply.text ?? JSON.stringify(reply.json ?? {}), {
      status: reply.status ?? 200,
      headers: { 'content-type': 'application/json' },
    });
  });
}

const callsTo = (host: string) => calls.filter((c) => c.host === host);
const telegramCalls = () => callsTo('api.telegram.org');
const awinCalls = () => calls.filter((c) => c.host === 'api.awin.com');
const shopeeCalls = () => callsTo('open-api.affiliate.shopee.com.br');

// ---------------------------------------------------------------------------------------------------------
(ENABLED ? describe : describe.skip)('Fluxo pagamento -> afiliados -> bots (e2e)', () => {
  jest.setTimeout(90_000);

  let app: INestApplication;
  let server: ReturnType<INestApplication['getHttpServer']>;
  let prisma: PrismaService;
  let planAccess: PlanAccessService;
  let connections: SocialConnectionsService;
  let crypto: CredentialCryptoService;
  let affiliateLinks: AffiliateLinksService;
  let templates: ContentTemplatesService;
  let tags: MarketplaceTagsService;
  let salesPosts: SalesPostsService;
  const jwt = new JwtService({ secret: JWT_SECRET });
  const stripe = new Stripe('sk_test_e2e_local_only');
  let seq = 0;
  // O Queue falso de test/__mocks__ não tem `getJob`: este spec troca só o enfileiramento e confere o que foi pedido.
  const enqueue = jest.fn(async (_salesPostId: string, _runAt?: Date) => undefined);

  beforeAll(async () => {
    // AppModule só depois do process.env acima: a validação de configuração roda ao compilar o módulo.
    const { AppModule } = await import('../src/app.module');
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(SalesPostDispatchQueueService)
      .useValue({ enqueue })
      .compile();
    app = moduleRef.createNestApplication({ rawBody: true });
    app.use(cookieParser());
    app.setGlobalPrefix('api/v1', { exclude: ['docs'] });
    await app.init();
    server = app.getHttpServer();

    const get = <T>(token: new (...args: never[]) => T): T => app.get(token, { strict: false });
    prisma = get(PrismaService);
    planAccess = get(PlanAccessService);
    connections = get(SocialConnectionsService);
    crypto = get(CredentialCryptoService);
    affiliateLinks = get(AffiliateLinksService);
    templates = get(ContentTemplatesService);
    tags = get(MarketplaceTagsService);
    salesPosts = get(SalesPostsService);
  });

  afterAll(async () => {
    await app?.close();
  });

  beforeEach(() => {
    enqueue.mockClear();
    calls.length = 0;
    shopeeScript = happyShopee;
    awinScript = () => ({ json: { url: 'https://www.awin1.com/cread.php?e2e=1' } });
    telegramScript = happyTelegram;
    jest.restoreAllMocks();
    installFakeFetch();
  });

  // ------------------------------------------------------------------------------------------ helpers
  async function createUser(label: string) {
    const user = await prisma.user.create({
      data: {
        name: `E2E ${label}`,
        email: `${label}-${randomUUID()}@e2e.local`,
        emailVerifiedAt: new Date(),
      },
    });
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
    return { id: user.id, cookie: `access_token=${token}` };
  }
  type TestUser = Awaited<ReturnType<typeof createUser>>;

  /**
   * Grava a conexão direto no banco, SEM passar pelo teto de grupos do plano: os cenários 1 a 6 precisam de usuários
   * FREE e Iniciante com um grupo já conectado. O teto em si é testado no cenário 7, pelo serviço e pela rota.
   */
  async function addTelegramGroup(userId: string) {
    seq += 1;
    const credential = JSON.stringify({
      botToken: `${100000 + seq}:${FAKE_BOT_TOKEN_MARK}_${seq}`,
      chatId: `-100123456${seq}`,
    });
    const created = await prisma.socialConnection.create({
      data: {
        userId,
        platform: 'TELEGRAM',
        label: `Grupo e2e ${seq}`,
        credential: crypto.encrypt(credential),
      },
      select: { id: true },
    });
    return created.id;
  }

  async function prepareUser(label: string) {
    const user = await createUser(label);
    await tags.upsert(user.id, { marketplace: 'SHOPEE', affiliateTag: 'e2e-afiliado' });
    const template = await templates.create(user.id, {
      name: 'Template e2e',
      body: '🔥 {nome} por R$ {preco}\n👉 {link}',
    });
    const connectionId = await addTelegramGroup(user.id);
    return { ...user, templateId: template.id, connectionId };
  }
  type Prepared = Awaited<ReturnType<typeof prepareUser>>;

  const productUrl = () => {
    seq += 1;
    return `https://shopee.com.br/Fone-Bluetooth-${seq}-i.${900000 + seq}.${7000000 + seq}`;
  };

  function compose(
    user: Prepared,
    opts: {
      mode?: 'draft' | 'publish';
      productUrl?: string;
      connectionId?: string;
      key?: string;
    } = {},
  ) {
    const mode = opts.mode ?? 'draft';
    const req = request(server)
      .post('/api/v1/sales-posts/compose')
      .set('Cookie', user.cookie)
      .send({
        productUrl: opts.productUrl ?? productUrl(),
        templateId: user.templateId,
        targetIds: [opts.connectionId ?? user.connectionId],
        mode,
      });
    return mode === 'draft' ? req : req.set('Idempotency-Key', opts.key ?? `e2e-${randomUUID()}`);
  }

  async function planOf(tier: string, billingCycle: 'MONTHLY' | 'YEARLY') {
    return prisma.plan.findFirstOrThrow({ where: { tier: tier as never, billingCycle } });
  }

  async function pendingPayment(userId: string, tier: string, billingCycle: 'MONTHLY' | 'YEARLY') {
    const plan = await planOf(tier, billingCycle);
    const paymentId = randomUUID();
    await prisma.payment.create({
      data: {
        id: paymentId,
        userId,
        provider: 'stripe',
        externalReference: `pending:${paymentId}`,
        amount: plan.priceInCents / 100,
        amountInMinor: plan.priceInCents,
        currency: 'brl',
        planId: plan.id,
        expiresAt: new Date(Date.now() + 30 * 60_000),
        status: 'PENDING',
      },
    });
    return { paymentId, plan };
  }

  function stripeEvent(type: string, object: Record<string, unknown>) {
    return {
      id: `evt_${randomUUID().replace(/-/g, '')}`,
      object: 'event',
      api_version: '2020-08-27',
      created: Math.floor(Date.now() / 1000),
      type,
      livemode: false,
      pending_webhooks: 1,
      request: { id: null, idempotency_key: null },
      data: { object },
    };
  }

  function sessionCompleted(
    userId: string,
    paymentId: string,
    planId: string,
    amount: number,
    overrides: Record<string, unknown> = {},
  ) {
    const id = randomUUID().replace(/-/g, '');
    return stripeEvent('checkout.session.completed', {
      id: `cs_test_${id}`,
      object: 'checkout.session',
      payment_status: 'paid',
      payment_intent: `pi_${id}`,
      currency: 'brl',
      amount_total: amount,
      client_reference_id: paymentId,
      metadata: { payment_id: paymentId, user_id: userId, plan_id: planId },
      ...overrides,
    });
  }

  function sendWebhook(
    event: unknown,
    opts: { secret?: string; tamper?: boolean; noSignature?: boolean } = {},
  ) {
    const payload = JSON.stringify(event);
    const header = stripe.webhooks.generateTestHeaderString({
      payload,
      secret: opts.secret ?? WEBHOOK_SECRET,
    });
    let req = request(server)
      .post('/api/v1/payments/webhooks/stripe')
      .set('Content-Type', 'application/json');
    if (!opts.noSignature) req = req.set('Stripe-Signature', header);
    return req.send(opts.tamper ? payload.replace('"paid"', '"unpaid"') : payload);
  }

  async function payAndConfirm(user: TestUser, tier: string, cycle: 'MONTHLY' | 'YEARLY') {
    const { paymentId, plan } = await pendingPayment(user.id, tier, cycle);
    const event = sessionCompleted(user.id, paymentId, plan.id, plan.priceInCents);
    const res = await sendWebhook(event);
    expect(res.status).toBe(200);
    return { paymentId, plan, event };
  }

  const auditCount = (action: string) => prisma.auditLog.count({ where: { action } });
  const postWithTargets = (id: string) =>
    prisma.salesPost.findUniqueOrThrow({
      where: { id },
      select: {
        status: true,
        imageUrl: true,
        message: true,
        targets: { select: { status: true, errorMessage: true, message: true } },
      },
    });

  // =========================================================================================================
  describe('1. Sem pagamento o bot não publica', () => {
    let free: Prepared;
    beforeAll(async () => {
      free = await prepareUser('free');
    });

    it('usuário novo nasce no plano FREE, sem automação', async () => {
      expect(await planAccess.hasAutomationAccess(free.id)).toBe(false);
    });

    it('POST /automation/posts (PlanFeatureGuard) recusa com 403', async () => {
      const res = await request(server)
        .post('/api/v1/automation/posts')
        .set('Cookie', free.cookie)
        .send({});
      expect(res.status).toBe(403);
      expect(telegramCalls()).toHaveLength(0);
    });

    it('compose em modo publish também recusa com 403 e não cria post nem chama o bot', async () => {
      const res = await compose(free, { mode: 'publish' });

      expect(res.status).toBe(403);
      expect(await prisma.salesPost.count({ where: { userId: free.id } })).toBe(0);
      expect(enqueue).not.toHaveBeenCalled();
      expect(telegramCalls()).toHaveLength(0);
    });

    it('rascunho (sem publicar) continua permitido e não chama o bot', async () => {
      const res = await compose(free, { mode: 'draft' });

      expect(res.status).toBe(201);
      expect(res.body.salesPost.status).toBe('DRAFT');
      expect(telegramCalls()).toHaveLength(0);
    });
  });

  // =========================================================================================================
  describe('2. Pagamento (webhook Stripe)', () => {
    it('assinatura inválida: 401, sem gravar nada e sem ativar plano', async () => {
      const user = await createUser('sigfail');
      const { paymentId, plan } = await pendingPayment(user.id, 'PRO', 'MONTHLY');
      const events = await prisma.webhookEvent.count();

      const res = await sendWebhook(
        sessionCompleted(user.id, paymentId, plan.id, plan.priceInCents),
        {
          secret: 'whsec_outro_segredo',
        },
      );

      expect(res.status).toBe(401);
      expect(await prisma.webhookEvent.count()).toBe(events);
      expect((await prisma.payment.findUniqueOrThrow({ where: { id: paymentId } })).status).toBe(
        'PENDING',
      );
      expect(await planAccess.hasAutomationAccess(user.id)).toBe(false);
    });

    it('sem o header Stripe-Signature: 400', async () => {
      const res = await sendWebhook({ any: 'thing' }, { noSignature: true });
      expect(res.status).toBe(400);
    });

    it('corpo adulterado depois de assinado: 401 e o plano não ativa', async () => {
      const user = await createUser('tamper');
      const { paymentId, plan } = await pendingPayment(user.id, 'PRO', 'MONTHLY');
      const event = sessionCompleted(user.id, paymentId, plan.id, plan.priceInCents, {
        payment_status: 'unpaid',
      });

      // Assinado como "unpaid" e adulterado para "paid" no envio.
      const payload = JSON.stringify(event);
      const header = stripe.webhooks.generateTestHeaderString({ payload, secret: WEBHOOK_SECRET });
      const res = await request(server)
        .post('/api/v1/payments/webhooks/stripe')
        .set('Content-Type', 'application/json')
        .set('Stripe-Signature', header)
        .send(payload.replace('"unpaid"', '"paid"'));

      expect(res.status).toBe(401);
      expect(await planAccess.hasAutomationAccess(user.id)).toBe(false);
    });

    it('valor pago menor que o do plano: não ativa, marca FAILED e audita PAYMENT_AMOUNT_MISMATCH', async () => {
      const user = await createUser('mismatch');
      const { paymentId, plan } = await pendingPayment(user.id, 'PRO', 'MONTHLY');
      const before = await auditCount('PAYMENT_AMOUNT_MISMATCH');

      const res = await sendWebhook(sessionCompleted(user.id, paymentId, plan.id, 100));

      expect(res.status).toBe(200);
      expect((await prisma.payment.findUniqueOrThrow({ where: { id: paymentId } })).status).toBe(
        'FAILED',
      );
      expect(await auditCount('PAYMENT_AMOUNT_MISMATCH')).toBe(before + 1);
      expect(await planAccess.hasAutomationAccess(user.id)).toBe(false);
    });

    it('moeda diferente da cobrada: não ativa', async () => {
      const user = await createUser('currency');
      const { paymentId, plan } = await pendingPayment(user.id, 'PRO', 'MONTHLY');

      const res = await sendWebhook(
        sessionCompleted(user.id, paymentId, plan.id, plan.priceInCents, { currency: 'usd' }),
      );

      expect(res.status).toBe(200);
      expect(await planAccess.hasAutomationAccess(user.id)).toBe(false);
    });

    it('pagamento "unpaid" (boleto/Pix pendente) não ativa o plano', async () => {
      const user = await createUser('unpaid');
      const { paymentId, plan } = await pendingPayment(user.id, 'PRO', 'MONTHLY');

      const res = await sendWebhook(
        sessionCompleted(user.id, paymentId, plan.id, plan.priceInCents, {
          payment_status: 'unpaid',
        }),
      );

      expect(res.status).toBe(200);
      expect((await prisma.payment.findUniqueOrThrow({ where: { id: paymentId } })).status).toBe(
        'PENDING',
      );
      expect(await planAccess.hasAutomationAccess(user.id)).toBe(false);
    });

    it('pagamento válido: confirma, ativa o plano PRO por 30 dias e audita', async () => {
      const user = await createUser('paid');
      const { paymentId, plan, event } = await payAndConfirm(user, 'PRO', 'MONTHLY');

      const payment = await prisma.payment.findUniqueOrThrow({ where: { id: paymentId } });
      expect(payment.status).toBe('CONFIRMED');
      const sub = await prisma.subscription.findUniqueOrThrow({ where: { userId: user.id } });
      expect(sub.status).toBe('ACTIVE');
      expect(sub.planId).toBe(plan.id);
      const days = ((sub.expiresAt?.getTime() ?? 0) - Date.now()) / 86_400_000;
      expect(days).toBeGreaterThan(29.9);
      expect(days).toBeLessThan(30.1);
      const stored = await prisma.webhookEvent.findFirstOrThrow({
        where: { provider: 'stripe', externalEventId: event.id },
      });
      expect(stored.status).toBe('PROCESSED');
      expect(await planAccess.hasAutomationAccess(user.id)).toBe(true);
    });

    it('reentrega do mesmo evento: 200 duplicate, sem ativar nem auditar duas vezes', async () => {
      const user = await createUser('replay');
      const { event } = await payAndConfirm(user, 'PRO', 'MONTHLY');
      const confirmed = await auditCount('PAYMENT_CONFIRMED');
      const subBefore = await prisma.subscription.findUniqueOrThrow({ where: { userId: user.id } });

      const res = await sendWebhook(event);

      expect(res.status).toBe(200);
      expect(res.body.duplicate).toBe(true);
      expect(await auditCount('PAYMENT_CONFIRMED')).toBe(confirmed);
      const subAfter = await prisma.subscription.findUniqueOrThrow({ where: { userId: user.id } });
      expect(subAfter.expiresAt?.getTime()).toBe(subBefore.expiresAt?.getTime());
    });
  });

  // =========================================================================================================
  describe('3. Fluxo completo: pago -> Shopee gera link -> texto e imagem -> bot publica no grupo', () => {
    let user: Prepared;
    let postId: string;
    let linkId: string;
    const key = `e2e-${randomUUID()}`;
    const url = productUrl();

    beforeAll(async () => {
      user = await prepareUser('fluxo');
      await payAndConfirm(user, 'PRO', 'MONTHLY');
    });

    it('rascunho: a Shopee valida o produto e gera o link; a prévia traz texto, preço e imagem', async () => {
      const res = await compose(user, { mode: 'draft', productUrl: url });

      expect(res.status).toBe(201);
      expect(res.body.product).toMatchObject({
        title: 'Fone Bluetooth E2E',
        imageUrl: 'https://cf.shopee.com.br/file/e2e-imagem',
        source: 'official-api',
      });
      expect(res.body.salesPost.status).toBe('DRAFT');
      linkId = res.body.affiliateLink.id;
      expect(res.body.affiliateLink.shortUrl).toContain(`/api/v1/r/${linkId}`);
      // Duas chamadas à API de afiliados: ler o produto e gerar o link.
      expect(shopeeCalls().map((c) => String(c.body.query).split('{')[0])).toEqual([
        'query',
        'mutation',
      ]);
      expect(telegramCalls()).toHaveLength(0);
      // A credencial da Shopee só vai no cabeçalho assinado, nunca no corpo nem na resposta.
      expect(JSON.stringify(res.body)).not.toContain(SHOPEE_SECRET);
      expect(shopeeCalls()[0].authorization).toMatch(
        /^SHA256 Credential=e2e-shopee-app, Signature=[0-9a-f]{64}, Timestamp=\d+$/,
      );
      expect(shopeeCalls()[0].rawBody).not.toContain(SHOPEE_SECRET);
    });

    it('publicar: cria o post SCHEDULED com o texto final, o link rastreável e o aviso de afiliado', async () => {
      const res = await compose(user, { mode: 'publish', productUrl: url, key });

      expect(res.status).toBe(201);
      postId = res.body.salesPost.id;
      expect(res.body.salesPost.status).toBe('SCHEDULED');
      expect(res.body.affiliateLink.id).toBe(linkId); // reaproveita o link, não gera outro
      expect(await prisma.affiliateLink.count({ where: { userId: user.id } })).toBe(1);
      const stored = await postWithTargets(postId);
      expect(stored.imageUrl).toBe('https://cf.shopee.com.br/file/e2e-imagem');
      expect(stored.targets).toHaveLength(1);
      expect(stored.targets[0].status).toBe('SCHEDULED');
      expect(stored.targets[0].message).toContain('Fone Bluetooth E2E');
      expect(stored.targets[0].message).toContain(`/api/v1/r/${linkId}?t=`);
      expect(stored.targets[0].message).toMatch(/afiliad/i);
      expect(enqueue).toHaveBeenCalledTimes(1);
      expect(enqueue.mock.calls[0][0]).toBe(postId);
      expect(telegramCalls()).toHaveLength(0); // ainda na fila: o bot só é chamado pelo worker
    });

    it('o mesmo Idempotency-Key devolve o mesmo post (200 replayed) e não cria outro', async () => {
      const res = await compose(user, { mode: 'publish', productUrl: url, key });

      expect(res.status).toBe(200);
      expect(res.body.replayed).toBe(true);
      expect(res.body.salesPost.id).toBe(postId);
      expect(
        await prisma.salesPost.count({ where: { userId: user.id, status: { not: 'DRAFT' } } }),
      ).toBe(1);
    });

    it('o worker publica no grupo: foto + legenda com o link, e o post vira SENT', async () => {
      await salesPosts.dispatch(postId, 'e2e-corr-1', false);

      expect(telegramCalls()).toHaveLength(1);
      const [sent] = telegramCalls();
      expect(sent.method).toBe('sendPhoto');
      expect(sent.body.photo).toBe('https://cf.shopee.com.br/file/e2e-imagem');
      expect(String(sent.body.chat_id)).toMatch(/^-100123456/);
      expect(sent.body.parse_mode).toBe('HTML');
      expect(String(sent.body.caption)).toContain(`/api/v1/r/${linkId}?t=`);
      expect(String(sent.body.caption).length).toBeLessThanOrEqual(1024);
      const stored = await postWithTargets(postId);
      expect(stored.status).toBe('SENT');
      expect(stored.targets[0]).toMatchObject({ status: 'SENT', errorMessage: null });
    });

    it('um segundo dispatch do mesmo post não reenvia (SENT é terminal)', async () => {
      await salesPosts.dispatch(postId, 'e2e-corr-2', false);
      expect(telegramCalls()).toHaveLength(0);
    });
  });

  // =========================================================================================================
  describe('4. Erros da API de afiliados (Shopee): nada é publicado e nada vaza', () => {
    let user: Prepared;
    beforeAll(async () => {
      user = await prepareUser('erros-afiliado');
      await payAndConfirm(user, 'PRO', 'MONTHLY');
    });

    async function expectNothingCreated(
      status: number,
      messagePart?: RegExp,
      mode: 'draft' | 'publish' = 'publish',
    ) {
      const links = await prisma.affiliateLink.count({ where: { userId: user.id } });
      const posts = await prisma.salesPost.count({ where: { userId: user.id } });
      const res = await compose(user, { mode });

      expect(res.status).toBe(status);
      if (messagePart) expect(JSON.stringify(res.body)).toMatch(messagePart);
      expect(await prisma.affiliateLink.count({ where: { userId: user.id } })).toBe(links);
      expect(await prisma.salesPost.count({ where: { userId: user.id } })).toBe(posts);
      expect(telegramCalls()).toHaveLength(0);
      const body = JSON.stringify(res.body);
      for (const secret of [SHOPEE_SECRET, SHOPEE_APP_ID, 'Signature=', 'Bearer']) {
        expect(body).not.toContain(secret);
      }
      return res;
    }

    it.each([401, 403, 429, 500, 503])(
      'HTTP %i ao ler o produto: 500 com mensagem fixa, sem retry e sem criar nada',
      async (status) => {
        shopeeScript = () => ({ status, json: { error: 'detalhe interno do terceiro' } });

        const res = await expectNothingCreated(500, /Falha ao chamar a API de afiliados da Shopee/);

        expect(JSON.stringify(res.body)).not.toContain('detalhe interno');
        expect(shopeeCalls()).toHaveLength(1); // nenhuma nova tentativa automática
      },
    );

    it('erro GraphQL (assinatura recusada): 400 com a mensagem do terceiro, nada criado', async () => {
      shopeeScript = () => ({ json: { errors: [{ message: 'Invalid Signature' }] } });
      await expectNothingCreated(400, /Invalid Signature/);
    });

    it('resposta que não é JSON (HTML de gateway): 500 genérico', async () => {
      shopeeScript = () => ({ text: '<html>Bad Gateway</html>' });
      const res = await expectNothingCreated(500, /Erro interno do servidor/);
      expect(JSON.stringify(res.body)).not.toContain('Bad Gateway');
    });

    it('timeout da API de afiliados: 500 genérico', async () => {
      shopeeScript = () => ({ fail: 'timeout' });
      await expectNothingCreated(500, /Erro interno do servidor/);
    });

    it('falha de rede: não cria nada', async () => {
      shopeeScript = () => ({ fail: 'network' });
      await expectNothingCreated(500);
    });

    it('produto inexistente na API (lista vazia): 400', async () => {
      shopeeScript = () => ({ json: { data: { productOfferV2: { nodes: [] } } } });
      await expectNothingCreated(400, /Produto não encontrado/);
    });

    it('leitura do produto ok mas a geração do link falha: não grava link nem post', async () => {
      shopeeScript = (query) =>
        query.includes('productOfferV2') ? happyShopee(query) : { status: 500 };
      await expectNothingCreated(500, /Falha ao chamar a API de afiliados da Shopee/);
      expect(shopeeCalls()).toHaveLength(2);
    });

    it('a API não devolve o link curto: 500, nada criado', async () => {
      shopeeScript = (query) =>
        query.includes('productOfferV2')
          ? happyShopee(query)
          : { json: { data: { generateShortLink: {} } } };
      await expectNothingCreated(500, /não retornou um link/);
    });

    it('URL de outro marketplace/host não suportado: 400 sem chamar nenhuma API', async () => {
      const res = await request(server)
        .post('/api/v1/sales-posts/compose')
        .set('Cookie', user.cookie)
        .send({
          productUrl: 'https://loja-desconhecida.example/produto/1',
          templateId: user.templateId,
          targetIds: [user.connectionId],
        });
      expect(res.status).toBe(400);
      expect(calls).toHaveLength(0);
    });

    it('imagem não-https da API é descartada: o post sai sem foto (sendMessage), nunca com URL insegura', async () => {
      shopeeScript = (query) => {
        const base = happyShopee(query) as {
          json: { data: Record<string, { nodes?: { imageUrl: string }[] }> };
        };
        if (query.includes('productOfferV2'))
          base.json.data.productOfferV2.nodes![0].imageUrl = 'http://inseguro.example/x.jpg';
        return base;
      };
      const connectionId = await addTelegramGroup(user.id);
      const res = await compose(user, { mode: 'publish', connectionId });

      expect(res.status).toBe(201);
      expect(res.body.product.imageUrl).toBeUndefined();
      await salesPosts.dispatch(res.body.salesPost.id, 'e2e-semfoto', false);
      expect(telegramCalls()[0].method).toBe('sendMessage');
      expect(telegramCalls()[0].body.photo).toBeUndefined();
    });
  });

  // =========================================================================================================
  describe('5. Erros do bot do Telegram ao publicar', () => {
    let user: Prepared;
    beforeAll(async () => {
      user = await prepareUser('erros-bot');
      await payAndConfirm(user, 'PRO', 'MONTHLY');
    });

    async function scheduled() {
      const connectionId = await addTelegramGroup(user.id);
      const res = await compose(user, { mode: 'publish', connectionId });
      expect(res.status).toBe(201);
      calls.length = 0;
      return { postId: res.body.salesPost.id as string, connectionId };
    }

    it('bot removido ou sem ser admin (403): FAILED com mensagem fixa, sem retry, sem vazar o token', async () => {
      const { postId, connectionId } = await scheduled();
      telegramScript = () => ({
        status: 403,
        json: { ok: false, description: 'Forbidden: bot was kicked from the group chat' },
      });

      await salesPosts.dispatch(postId, 'e2e-403', false);

      const stored = await postWithTargets(postId);
      expect(stored.status).toBe('FAILED');
      expect(stored.targets[0].status).toBe('FAILED');
      expect(stored.targets[0].errorMessage).toBe('Telegram respondeu 403');
      expect(stored.targets[0].errorMessage).not.toContain(FAKE_BOT_TOKEN_MARK);
      expect(stored.targets[0].errorMessage).not.toContain('kicked');
      expect(telegramCalls()).toHaveLength(1);
      // Hoje a conexão NÃO é desativada sozinha: o usuário só vê o erro do post.
      expect(
        (await prisma.socialConnection.findUniqueOrThrow({ where: { id: connectionId } })).isActive,
      ).toBe(true);
    });

    it('legenda acima do limite (400): mensagem fixa do produto, sem retry', async () => {
      const { postId } = await scheduled();
      telegramScript = () => ({
        status: 400,
        json: { ok: false, description: 'Bad Request: message caption is too long' },
      });

      await salesPosts.dispatch(postId, 'e2e-caption', false);

      const stored = await postWithTargets(postId);
      expect(stored.targets[0].status).toBe('FAILED');
      expect(stored.targets[0].errorMessage).toMatch(/aceitam até 1024 caracteres/);
      expect(telegramCalls()).toHaveLength(1);
    });

    it('429 do Telegram: o job pede nova tentativa, o alvo segue SCHEDULED e a tentativa seguinte envia', async () => {
      const { postId } = await scheduled();
      telegramScript = () => ({ status: 429, json: { ok: false, parameters: { retry_after: 3 } } });

      await expect(salesPosts.dispatch(postId, 'e2e-429-a', false)).rejects.toBeInstanceOf(
        RetryableDispatchError,
      );
      expect((await postWithTargets(postId)).targets[0].status).toBe('SCHEDULED');

      telegramScript = happyTelegram;
      await salesPosts.dispatch(postId, 'e2e-429-b', false);

      const stored = await postWithTargets(postId);
      expect(stored.status).toBe('SENT');
      expect(stored.targets[0].status).toBe('SENT');
      expect(telegramCalls()).toHaveLength(2);
    });

    it('429 na última tentativa: vira FAILED (não fica em fila para sempre)', async () => {
      const { postId } = await scheduled();
      telegramScript = () => ({ status: 429, json: { ok: false } });

      // Na última tentativa o dispatch grava FAILED e ainda lança, para o BullMQ marcar o job como falho.
      await expect(salesPosts.dispatch(postId, 'e2e-429-last', true)).rejects.toBeInstanceOf(
        RetryableDispatchError,
      );

      const stored = await postWithTargets(postId);
      expect(stored.status).toBe('FAILED');
      expect(stored.targets[0].errorMessage).toBe('Telegram respondeu 429');
    });

    it('falha de rede ao chamar o Telegram: tentativa nova, e o erro não expõe o token do bot', async () => {
      const { postId } = await scheduled();
      telegramScript = () => ({ fail: 'network' });

      await expect(salesPosts.dispatch(postId, 'e2e-net', false)).rejects.toBeInstanceOf(
        RetryableDispatchError,
      );

      const stored = await postWithTargets(postId);
      expect(stored.targets[0].status).toBe('SCHEDULED');
      expect(JSON.stringify(stored)).not.toContain(FAKE_BOT_TOKEN_MARK);
    });

    it('200 sem message_id (HTML de gateway): FAILED "não confirmou", sem reenviar (evita post duplicado)', async () => {
      const { postId } = await scheduled();
      telegramScript = () => ({ status: 200, text: '<html>captive portal</html>' });

      await salesPosts.dispatch(postId, 'e2e-unconfirmed', false);

      const stored = await postWithTargets(postId);
      expect(stored.targets[0].status).toBe('FAILED');
      expect(stored.targets[0].errorMessage).toBe('Telegram não confirmou a publicação');
      expect(telegramCalls()).toHaveLength(1);
    });

    it('nenhum erro gravado em nenhum alvo contém o token de algum bot', async () => {
      const leaked = await prisma.salesPostTarget.count({
        where: { errorMessage: { contains: FAKE_BOT_TOKEN_MARK } },
      });
      expect(leaked).toBe(0);
    });
  });

  // =========================================================================================================
  describe('6. Pagamento deixa de valer: o bot volta a ser barrado', () => {
    it('reembolso total (charge.refunded): revoga o plano e a publicação volta a dar 403', async () => {
      const user = await prepareUser('reembolso');
      const { paymentId } = await payAndConfirm(user, 'PRO', 'MONTHLY');
      expect((await compose(user, { mode: 'publish' })).status).toBe(201);
      const payment = await prisma.payment.findUniqueOrThrow({ where: { id: paymentId } });

      const res = await sendWebhook(
        stripeEvent('charge.refunded', {
          id: `ch_${randomUUID().replace(/-/g, '')}`,
          object: 'charge',
          amount: payment.amountInMinor,
          amount_refunded: payment.amountInMinor,
          refunded: true,
          currency: 'brl',
          payment_intent: payment.providerPaymentIntentId,
          metadata: { payment_id: paymentId },
        }),
      );

      expect(res.status).toBe(200);
      expect((await prisma.payment.findUniqueOrThrow({ where: { id: paymentId } })).status).toBe(
        'REFUNDED',
      );
      expect(await planAccess.hasAutomationAccess(user.id)).toBe(false);
      const blocked = await compose(user, {
        mode: 'publish',
        connectionId: await addTelegramGroup(user.id),
      });
      expect(blocked.status).toBe(403);
    });

    it('assinatura vencida: nem /automation/posts nem o compose em publish funcionam', async () => {
      const user = await prepareUser('vencida');
      await payAndConfirm(user, 'PRO', 'MONTHLY');
      await prisma.subscription.update({
        where: { userId: user.id },
        data: { expiresAt: new Date(Date.now() - 60_000) },
      });

      expect(await planAccess.hasAutomationAccess(user.id)).toBe(false);
      const direct = await request(server)
        .post('/api/v1/automation/posts')
        .set('Cookie', user.cookie)
        .send({});
      expect(direct.status).toBe(403);
      expect((await compose(user, { mode: 'publish' })).status).toBe(403);
    });

    it('plano pago SEM automação (Iniciante): hoje o bot também fica barrado', async () => {
      const user = await prepareUser('iniciante');
      await payAndConfirm(user, 'STARTER', 'MONTHLY');

      expect(await planAccess.hasAutomationAccess(user.id)).toBe(false);
      expect((await compose(user, { mode: 'publish' })).status).toBe(403);
    });
  });

  // =========================================================================================================
  describe('7. Limite de grupos/canais por plano', () => {
    let n = 0;
    const credential = () => {
      n += 1;
      return JSON.stringify({
        botToken: `${300000 + n}:${FAKE_BOT_TOKEN_MARK}_L${n}`,
        chatId: `-100777${n}`,
      });
    };
    const connect = (userId: string) =>
      connections.create(userId, {
        platform: 'TELEGRAM',
        label: `Grupo limite ${n + 1}`,
        credential: credential(),
      } as never);
    const countGroups = (userId: string) => prisma.socialConnection.count({ where: { userId } });

    it('FREE: o plano não inclui grupos (403) e nada é gravado', async () => {
      const user = await createUser('limite-free');

      await expect(connect(user.id)).rejects.toThrow('não inclui conexão de grupos ou canais');
      expect(await countGroups(user.id)).toBe(0);
    });

    it('Iniciante (pago, sem automação): também não conecta grupo', async () => {
      const user = await createUser('limite-starter');
      await payAndConfirm(user, 'STARTER', 'MONTHLY');

      await expect(connect(user.id)).rejects.toThrow('não inclui conexão de grupos ou canais');
      expect(await countGroups(user.id)).toBe(0);
    });

    it('PRO (limite 3): aceita três e o quarto é recusado, também pela rota HTTP', async () => {
      const user = await createUser('limite-pro');
      await payAndConfirm(user, 'PRO', 'MONTHLY');

      for (let i = 0; i < 3; i += 1) await connect(user.id);
      expect(await countGroups(user.id)).toBe(3);

      await expect(connect(user.id)).rejects.toThrow('Limite de 3 grupos ou canais');
      const http = await request(server)
        .post('/api/v1/automation/connections')
        .set('Cookie', user.cookie)
        .send({ platform: 'TELEGRAM', label: 'Quarto', credential: credential() });
      expect(http.status).toBe(403);
      expect(JSON.stringify(http.body)).toContain('Limite de 3 grupos ou canais');
      expect(await countGroups(user.id)).toBe(3);
    });

    it('PRO com uma vaga e doze criações ao mesmo tempo: nunca passa do teto (exatamente uma entra)', async () => {
      const user = await createUser('limite-corrida');
      await payAndConfirm(user, 'PRO', 'MONTHLY');
      await connect(user.id);
      await connect(user.id); // 2 de 3

      // Atenção: este teste NÃO prova a trava advisory. Tirando a trava ele continua passando neste ambiente (um
      // processo, a corrida não aparece). Ele confere o invariante; a ordem trava-antes-de-contar é do teste unitário.
      const results = await Promise.allSettled(Array.from({ length: 12 }, () => connect(user.id)));

      expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
      expect(results.filter((r) => r.status === 'rejected')).toHaveLength(11);
      expect(await countGroups(user.id)).toBe(3);
    });

    it('limite de um usuário não conta as conexões de outro', async () => {
      const a = await createUser('limite-a');
      const b = await createUser('limite-b');
      await payAndConfirm(a, 'PRO', 'MONTHLY');
      await payAndConfirm(b, 'PRO', 'MONTHLY');
      for (let i = 0; i < 3; i += 1) await connect(a.id);

      await expect(connect(b.id)).resolves.toBeDefined();
    });

    it('Enterprise (sem limite): conecta cinco sem problema', async () => {
      const user = await createUser('limite-enterprise');
      await payAndConfirm(user, 'ENTERPRISE', 'MONTHLY');

      for (let i = 0; i < 5; i += 1) await connect(user.id);

      expect(await countGroups(user.id)).toBe(5);
    });

    it('plano revogado por estorno: quem já tem grupos os mantém, mas não cria novos', async () => {
      const user = await createUser('limite-estorno');
      const { paymentId } = await payAndConfirm(user, 'PRO', 'MONTHLY');
      await connect(user.id);
      const payment = await prisma.payment.findUniqueOrThrow({ where: { id: paymentId } });

      await sendWebhook(
        stripeEvent('charge.refunded', {
          id: `ch_${randomUUID().replace(/-/g, '')}`,
          object: 'charge',
          amount: payment.amountInMinor,
          amount_refunded: payment.amountInMinor,
          refunded: true,
          currency: 'brl',
          payment_intent: payment.providerPaymentIntentId,
          metadata: { payment_id: paymentId },
        }),
      );

      await expect(connect(user.id)).rejects.toThrow(ForbiddenException);
      expect(await countGroups(user.id)).toBe(1);
    });
  });

  // =========================================================================================================
  describe('8. Erros da API de afiliados da Awin (credencial por usuário)', () => {
    const AWIN_TOKEN = 'e2e-awin-token-secreto';
    let user: Prepared;
    const create = (url = 'https://loja.example.com.br/produto/1') =>
      affiliateLinks.create(user.id, { marketplace: 'AWIN_OUTRAS', productUrl: url } as never);
    const linkCount = () => prisma.affiliateLink.count({ where: { userId: user.id } });

    beforeAll(async () => {
      user = await prepareUser('awin');
      await payAndConfirm(user, 'PRO', 'MONTHLY');
      await tags.upsert(user.id, {
        marketplace: 'AWIN_OUTRAS',
        affiliateTag: JSON.stringify({
          apiToken: AWIN_TOKEN,
          publisherId: '123456',
          advertiserId: '7890',
        }),
      });
    });

    it('caminho feliz: gera o link, grava e manda o token só no cabeçalho Authorization', async () => {
      const before = await linkCount();

      const link = await create();

      expect(link).toBeDefined();
      expect(await linkCount()).toBe(before + 1);
      expect(awinCalls()).toHaveLength(1);
      expect(awinCalls()[0].authorization).toBe(`Bearer ${AWIN_TOKEN}`);
      expect(awinCalls()[0].rawBody).not.toContain(AWIN_TOKEN);
      expect(awinCalls()[0].body).toMatchObject({ advertiserId: 7890 });
    });

    // Comportamento ATUAL: a Awin transforma qualquer falha do terceiro em 400 (inclusive 429 e 5xx, que são
    // transitórios), sem retry. Os testes fixam o que importa de segurança e consistência de dados.
    it.each([401, 403, 429, 500, 503])(
      'HTTP %i da Awin: recusa com a mensagem fixa, sem retry, sem criar link e sem vazar o token',
      async (status) => {
        awinScript = () => ({ status, json: {} });
        const before = await linkCount();

        await expect(create()).rejects.toThrow(`Awin respondeu ${status}`);

        expect(await linkCount()).toBe(before);
        expect(awinCalls()).toHaveLength(1);
      },
    );

    it('a Awin explica o erro no corpo: repassa a mensagem dela e continua sem criar nada', async () => {
      awinScript = () => ({ status: 401, json: { message: 'Invalid token' } });
      const before = await linkCount();

      await expect(create()).rejects.toThrow('Invalid token');

      expect(await linkCount()).toBe(before);
    });

    it('200 sem link, ou com corpo que não é JSON: recusa sem criar link', async () => {
      const before = await linkCount();

      awinScript = () => ({ json: {} });
      await expect(create()).rejects.toThrow('Awin não retornou um link de afiliado');
      awinScript = () => ({ text: '<html>Bad Gateway</html>' });
      await expect(create()).rejects.toThrow('Awin não retornou um link de afiliado');

      expect(await linkCount()).toBe(before);
    });

    it('timeout e falha de rede: erro inesperado (não 400), sem criar link e sem expor o token', async () => {
      const before = await linkCount();

      for (const fail of ['timeout', 'network'] as const) {
        awinScript = () => ({ fail });
        const error = await create().then(
          () => undefined,
          (e: unknown) => e,
        );
        expect(error).toBeInstanceOf(Error);
        expect(String((error as Error).message)).not.toContain(AWIN_TOKEN);
      }

      expect(await linkCount()).toBe(before);
    });

    it('sem credencial cadastrada: 400 sem chamar a Awin', async () => {
      const other = await prepareUser('awin-sem-tag');
      await payAndConfirm(other, 'PRO', 'MONTHLY');
      calls.length = 0;

      await expect(
        affiliateLinks.create(other.id, {
          marketplace: 'AWIN_OUTRAS',
          productUrl: 'https://loja.example.com.br/produto/2',
        } as never),
      ).rejects.toThrow(/Configure seu ID de afiliado/);

      expect(awinCalls()).toHaveLength(0);
    });
  });
});
