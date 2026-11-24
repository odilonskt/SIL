import { createHmac } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { PlanAccessService } from '../shared/plan-access/plan-access.service';
import { PrismaService } from '../shared/prisma/prisma.service';
import { CacheService } from '../shared/redis/cache.service';
import { ReferralsService } from '../referrals/referrals.service';
import { PaymentProviderRegistry } from './payment-provider.registry';
import { PaymentProvider } from './interfaces/payment-provider.interface';
import { MailService } from '../shared/mail/mail.service';
import { PaymentsService } from './payments.service';
import { MercadoPagoProvider } from './providers/mercadopago.provider';
import { StripeProvider } from './providers/stripe.provider';

// Utilitários só de teste (não importados por código de produção): um Prisma
// em memória com a semântica que o webhook usa (chave única, upsert, claim por
// updateMany e rollback de $transaction), para provar sequências reais como
// `pending` -> `approved` em vez de só contar chamadas de mock.

export const SECRET = 'webhook-secret';
export const ACCESS_TOKEN = 'mp-access-token';
export const STRIPE_SECRET_KEY = 'sk_test_synthetic';
export const STRIPE_WEBHOOK_SECRET = 'whsec_synthetic';

export function buildSignature(
  dataId: string,
  xRequestId: string,
  ts = String(Math.floor(Date.now() / 1000)),
) {
  const manifest = `id:${dataId};request-id:${xRequestId};ts:${ts};`;
  const hash = createHmac('sha256', SECRET).update(manifest).digest('hex');
  return `ts=${ts},v1=${hash}`;
}

type Row = Record<string, unknown> & { id: string };

export function p2002() {
  return Object.assign(new Error('Unique constraint failed'), { code: 'P2002' });
}

export function createFakePrisma() {
  let events = new Map<string, Row>();
  let payments = new Map<string, Row>();
  let seq = 0;
  const locks = new Map<string, Promise<void>>();
  const lockKeys: string[] = [];
  const transactions: unknown[] = [];
  const eventKey = (w: { provider: string; externalEventId: string }) =>
    `${w.provider}|${w.externalEventId}`;
  const clone = (m: Map<string, Row>) => new Map([...m].map(([k, v]) => [k, { ...v }]));

  const prisma = {
    webhookEvent: {
      findUnique: jest.fn(
        async ({
          where,
        }: {
          where: {
            id?: string;
            provider_externalEventId?: { provider: string; externalEventId: string };
          };
        }) => {
          const row = where.id
            ? [...events.values()].find((r) => r.id === where.id)
            : events.get(eventKey(where.provider_externalEventId!));
          return row ? { ...row } : null;
        },
      ),
      create: jest.fn(async ({ data }: { data: { provider: string; externalEventId: string } }) => {
        const key = eventKey(data);
        if (events.has(key)) throw p2002();
        seq += 1;
        const row: Row = {
          id: `evt-${seq}`,
          status: 'RECEIVED',
          attempts: 1,
          lastError: null,
          processedAt: null,
          receivedAt: new Date(),
          ...data,
        };
        events.set(key, row);
        return { ...row };
      }),
      upsert: jest.fn(
        async ({
          where,
          create,
          update,
        }: {
          where: { provider_externalEventId: { provider: string; externalEventId: string } };
          create: Record<string, unknown>;
          update: { attempts?: { increment: number } };
        }) => {
          const key = eventKey(where.provider_externalEventId);
          const existing = events.get(key);
          if (existing) {
            existing.attempts = (existing.attempts as number) + (update.attempts?.increment ?? 0);
            return { ...existing };
          }
          seq += 1;
          const row: Row = {
            id: `evt-${seq}`,
            status: 'RECEIVED',
            attempts: 1,
            lastError: null,
            processedAt: null,
            receivedAt: new Date(),
            ...create,
          };
          events.set(key, row);
          return { ...row };
        },
      ),
      // Atômico como o UPDATE ... WHERE do Postgres: só um claim vence.
      updateMany: jest.fn(
        async ({
          where,
          data,
        }: {
          where: { id: string; status?: { not: string } };
          data: Record<string, unknown>;
        }) => {
          const row = [...events.values()].find((r) => r.id === where.id);
          if (!row || (where.status?.not && row.status === where.status.not)) {
            return { count: 0 };
          }
          Object.assign(row, data);
          return { count: 1 };
        },
      ),
      update: jest.fn(
        async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
          const row = [...events.values()].find((r) => r.id === where.id);
          if (!row) throw new Error('not found');
          Object.assign(row, data);
          return { ...row };
        },
      ),
      findFirst: jest.fn(
        async ({
          where,
        }: {
          where: { provider?: string; externalEventId?: { in: string[] }; status?: string };
        }) => {
          const row = [...events.values()].find(
            (r) =>
              (!where.provider || r.provider === where.provider) &&
              (!where.externalEventId ||
                where.externalEventId.in.includes(r.externalEventId as string)) &&
              (!where.status || r.status === where.status),
          );
          return row ? { ...row } : null;
        },
      ),
    },
    plan: { findUnique: jest.fn(), findMany: jest.fn() },
    subscription: { upsert: jest.fn(), findUnique: jest.fn() },
    user: { findUnique: jest.fn().mockResolvedValue({ email: 'user@example.com' }) },
    payment: {
      findUnique: jest.fn(async ({ where }: { where: { externalReference: string } }) => {
        const row = payments.get(where.externalReference);
        return row ? { ...row } : null;
      }),
      upsert: jest.fn(
        async ({
          where,
          update,
          create,
        }: {
          where: { externalReference: string };
          update: Record<string, unknown>;
          create: Record<string, unknown>;
        }) => {
          const existing = payments.get(where.externalReference);
          if (existing) {
            Object.assign(existing, update);
            return { ...existing };
          }
          seq += 1;
          const row: Row = { id: `pay-${seq}`, createdAt: new Date(), ...create };
          payments.set(where.externalReference, row);
          return { ...row };
        },
      ),
      update: jest.fn(
        async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
          const entry = [...payments.entries()].find(([, r]) => r.id === where.id);
          if (!entry) throw new Error('not found');
          const [key, row] = entry;
          Object.assign(row, data);
          // Como o índice único no banco: mudar externalReference muda a chave.
          if (typeof data.externalReference === 'string' && data.externalReference !== key) {
            payments.delete(key);
            payments.set(data.externalReference, row);
          }
          return { ...row };
        },
      ),
      // Atômico como o UPDATE ... WHERE status do Postgres: só quem ainda vê o status esperado vence.
      updateMany: jest.fn(
        async ({
          where,
          data,
        }: {
          where: { id: string; status: string };
          data: Record<string, unknown>;
        }) => {
          const row = [...payments.values()].find(
            (r) => r.id === where.id && r.status === where.status,
          );
          if (!row) return { count: 0 };
          Object.assign(row, data);
          return { count: 1 };
        },
      ),
      findFirst: jest.fn(
        async ({
          where,
        }: {
          where: {
            id?: unknown;
            userId?: string;
            status?: string;
            provider?: string;
            planId?: string;
          };
        }) => {
          if (typeof where.id !== 'string') return null;
          const row = [...payments.values()].find(
            (r) =>
              r.id === where.id &&
              r.userId === where.userId &&
              r.status === where.status &&
              (where.provider === undefined || r.provider === where.provider) &&
              (where.planId === undefined || r.planId === where.planId),
          );
          return row ? { ...row } : null;
        },
      ),
    },
    auditLog: { create: jest.fn() },
    // Trava de linha (SELECT ... FOR UPDATE) da revogação: o fake serializa tudo, então só registra a chamada.
    $queryRaw: jest.fn(),
    // Rollback de verdade: se o callback lança, o estado volta ao snapshot. O `tx` é um
    // objeto distinto do `prisma` (para provar que as leituras dentro da transação o usam) e
    // o `$executeRaw` dele modela `pg_advisory_xact_lock`: lock por chave, liberado só quando
    // a transação termina (commit ou rollback), como no Postgres.
    $transaction: jest.fn(async (cb: (tx: unknown) => Promise<unknown>) => {
      const snapshot = { events: clone(events), payments: clone(payments) };
      const releases: Array<() => void> = [];
      const tx = Object.assign(Object.create(prisma), {
        $executeRaw: jest.fn(async (_strings: TemplateStringsArray, key: string) => {
          lockKeys.push(key);
          const previous = locks.get(key) ?? Promise.resolve();
          let release!: () => void;
          const current = new Promise<void>((resolve) => {
            release = resolve;
          });
          locks.set(
            key,
            previous.then(() => current),
          );
          releases.push(release);
          await previous;
          return 1;
        }),
      });
      transactions.push(tx);
      try {
        return await cb(tx);
      } catch (error) {
        events = snapshot.events;
        payments = snapshot.payments;
        throw error;
      } finally {
        releases.forEach((release) => release());
      }
    }),
  };

  return {
    prisma,
    /** Chaves de `pg_advisory_xact_lock` pedidas, na ordem. */
    lockKeys,
    /** Clientes transacionais entregues aos callbacks de `$transaction`. */
    transactions,
    /** Payment PENDING criado no checkout (3º segmento do external_reference). */
    seedCheckout: (overrides: Record<string, unknown> = {}) => {
      seq += 1;
      const id = String(overrides.id ?? 'chk-1');
      payments.set(`pending:${id}`, {
        id,
        userId: 'user-1',
        provider: 'mercadopago',
        planId: 'plan-1',
        status: 'PENDING',
        amount: 99,
        externalReference: `pending:${id}`,
        createdAt: new Date(),
        ...overrides,
      });
    },
    seedPayment: (externalReference: string, row: Record<string, unknown>) => {
      seq += 1;
      payments.set(externalReference, { id: `pay-${seq}`, createdAt: new Date(), ...row });
    },
    seedEvent: (provider: string, externalEventId: string, row: Record<string, unknown>) => {
      seq += 1;
      events.set(eventKey({ provider, externalEventId }), {
        id: `evt-${seq}`,
        provider,
        externalEventId,
        status: 'RECEIVED',
        attempts: 1,
        lastError: null,
        processedAt: null,
        receivedAt: new Date(),
        ...row,
      });
    },
    getEvent: (provider: string, externalEventId: string) =>
      events.get(eventKey({ provider, externalEventId })),
    getPayment: (externalReference: string) => payments.get(externalReference),
    eventCount: () => events.size,
  };
}

export async function buildWebhookService(
  overrides: { referralFinalCents?: number; realStripe?: boolean } = {},
) {
  const fake = createFakePrisma();
  const config: Record<string, unknown> = {
    MERCADOPAGO_WEBHOOK_SECRET: SECRET,
    MERCADOPAGO_ACCESS_TOKEN: ACCESS_TOKEN,
    ...(overrides.realStripe && {
      STRIPE_SECRET_KEY: STRIPE_SECRET_KEY,
      STRIPE_WEBHOOK_SECRET: STRIPE_WEBHOOK_SECRET,
    }),
  };
  const configService = { get: jest.fn((key: string) => config[key]) } as unknown as ConfigService;
  const mercadoPagoProvider = new MercadoPagoProvider(configService);
  // `realStripe`: o StripeProvider verdadeiro (assinatura e tolerância do SDK), em vez do dublê.
  const stripeProvider = overrides.realStripe
    ? new StripeProvider(configService)
    : { name: 'stripe', createCheckout: jest.fn(), parseWebhookEvent: jest.fn() };
  const registry = new PaymentProviderRegistry([
    mercadoPagoProvider,
    stripeProvider as unknown as PaymentProvider,
  ]);
  registry.onModuleInit();

  const referrals = {
    referralDiscountFor: jest.fn(),
    acceptedPaidCents: jest.fn(
      async (_userId: string, plan: { priceInCents: number }, _db?: unknown) =>
        overrides.referralFinalCents
          ? [plan.priceInCents, overrides.referralFinalCents]
          : [plan.priceInCents],
    ),
    recordConversion: jest.fn(),
  };
  const planAccess = { revokePaidPlan: jest.fn() };
  const mailService = {
    sendPaymentApprovedEmail: jest.fn(),
    sendPaymentFailedEmail: jest.fn(),
    sendPlanChangedEmail: jest.fn(),
  };

  const moduleRef = await Test.createTestingModule({
    providers: [
      PaymentsService,
      { provide: PrismaService, useValue: fake.prisma },
      { provide: ReferralsService, useValue: referrals },
      { provide: PlanAccessService, useValue: planAccess },
      { provide: MailService, useValue: mailService },
      { provide: ConfigService, useValue: configService },
      { provide: MercadoPagoProvider, useValue: mercadoPagoProvider },
      { provide: PaymentProviderRegistry, useValue: registry },
      {
        provide: CacheService,
        useValue: {
          remember: (_k: string, _t: number, load: () => unknown) => load(),
          invalidate: jest.fn(),
        },
      },
    ],
  }).compile();

  const fetchMock = jest.fn();
  global.fetch = fetchMock as unknown as typeof fetch;

  /** Faz a API do Mercado Pago responder o estado real "atual" do pagamento. */
  const setProviderPayment = (payment: Record<string, unknown> | null) => {
    fetchMock.mockImplementation(async () => ({
      ok: payment !== null,
      json: async () => payment,
    }));
  };

  return {
    ...fake,
    service: moduleRef.get(PaymentsService),
    stripeProvider: stripeProvider as unknown as {
      parseWebhookEvent: jest.Mock;
      createCheckout: jest.Mock;
    },
    config,
    referrals,
    planAccess,
    mailService,
    fetchMock,
    setProviderPayment,
    deliver: (dataId = '999', requestId = 'req-1') =>
      moduleRef.get(PaymentsService).handleMercadoPagoWebhook({
        dataId,
        xRequestId: requestId,
        xSignature: buildSignature(dataId, requestId),
      }),
  };
}

export const mpPayment = (overrides: Record<string, unknown> = {}) => ({
  id: 999,
  status: 'approved',
  transaction_amount: 99,
  currency_id: 'BRL',
  external_reference: 'user-1:plan-1:chk-1',
  ...overrides,
});

export const PLAN = { id: 'plan-1', billingCycle: 'MONTHLY', priceInCents: 9900 };
