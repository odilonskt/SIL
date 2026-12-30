import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { ReferralsService } from '../../referrals/referrals.service';
import { MailService } from '../../shared/mail/mail.service';
import { PlanAccessService } from '../../shared/plan-access/plan-access.service';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { CacheService } from '../../shared/redis/cache.service';
import { PaymentEvent, PaymentProvider } from '../domain/payment.ports';
import { MercadoPagoProvider } from '../infrastructure/mercadopago.provider';
import { PaymentProviderRegistry } from './payment-provider.registry';
import { PaymentsService } from './payments.service';

// Utilitários só de teste (não importados por código de produção): um Prisma em memória com a semântica que o
// webhook usa (chave única, upsert, claim por updateMany e rollback de $transaction), para provar sequências reais
// como `pending` -> `approved` em vez de só contar chamadas de mock.

export const MP_ACCESS_TOKEN = 'TEST-synthetic';
export const MP_WEBHOOK_SECRET = 'synthetic-webhook-secret';
export const PAYMENT_ID = '11111111-1111-4111-8111-111111111111';
export const MP_PAYMENT_ID = '1001';
export const PLAN = { id: 'plan-1', billingCycle: 'MONTHLY', priceInCents: 9900 };

type Row = Record<string, unknown> & { id: string };
type Where = Record<string, unknown>;
type Audit = { action: string; entity?: string; entityId?: string; userId?: string };

export function p2002() {
  return Object.assign(new Error('Unique constraint failed'), { code: 'P2002' });
}

/** Matcher mínimo do `where` do Prisma usado pelo service: igualdade, in, not, gt, lt, startsWith e OR. */
function matches(row: Where, where: Where): boolean {
  return Object.entries(where).every(([key, cond]) => {
    if (key === 'OR') return (cond as Where[]).some((w) => matches(row, w));
    const value = row[key];
    if (cond !== null && typeof cond === 'object' && !(cond instanceof Date)) {
      const c = cond as Where;
      if ('in' in c) return (c.in as unknown[]).includes(value);
      if ('not' in c) return value !== c.not;
      if ('gt' in c) return value instanceof Date && value > (c.gt as Date);
      if ('lt' in c) return value instanceof Date && value < (c.lt as Date);
      if ('startsWith' in c) return String(value).startsWith(c.startsWith as string);
    }
    return (value ?? null) === (cond ?? null);
  });
}

/** Estado de um pagamento como o provedor o devolveria. */
export const paymentEvent = (overrides: Partial<PaymentEvent> = {}): PaymentEvent => ({
  eventId: `${MP_PAYMENT_ID}:approved:accredited`,
  status: 'CONFIRMED',
  providerPaymentId: MP_PAYMENT_ID,
  paymentId: PAYMENT_ID,
  amountInMinor: 9900,
  currency: 'brl',
  ...overrides,
});

export function createFakePrisma() {
  let events = new Map<string, Row>();
  let payments: Row[] = [];
  let audits: Audit[] = [];
  let seq = 0;
  const locks = new Map<string, Promise<void>>();
  const lockKeys: string[] = [];
  const transactions: unknown[] = [];
  const eventKey = (w: { provider: string; externalEventId: string }) =>
    `${w.provider}|${w.externalEventId}`;
  const first = (rows: Row[], where: Where) => {
    const row = rows.find((r) => matches(r, where));
    return row ? { ...row } : null;
  };

  const prisma = {
    webhookEvent: {
      upsert: jest.fn(
        async ({
          where,
          create,
          update,
        }: {
          where: { provider_externalEventId: { provider: string; externalEventId: string } };
          create: Where;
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
            ...create,
          };
          events.set(key, row);
          return { ...row };
        },
      ),
      // Atômico como o UPDATE ... WHERE do Postgres: só um claim vence.
      updateMany: jest.fn(async ({ where, data }: { where: Where; data: Where }) => {
        const hit = [...events.values()].filter((r) => matches(r, where));
        hit.forEach((r) => Object.assign(r, data));
        return { count: hit.length };
      }),
      update: jest.fn(async ({ where, data }: { where: { id: string }; data: Where }) => {
        const row = [...events.values()].find((r) => r.id === where.id);
        if (!row) throw new Error('not found');
        Object.assign(row, data);
        return { ...row };
      }),
      findFirst: jest.fn(async ({ where }: { where: Where }) => first([...events.values()], where)),
    },
    plan: { findUnique: jest.fn(), findMany: jest.fn() },
    planPrice: { findUnique: jest.fn().mockResolvedValue(null) },
    subscription: { upsert: jest.fn(), findUnique: jest.fn() },
    user: { findUnique: jest.fn().mockResolvedValue({ email: 'user@example.com' }) },
    payment: {
      findUnique: jest.fn(async ({ where }: { where: Where }) => first(payments, where)),
      findFirst: jest.fn(async ({ where }: { where: Where }) => first(payments, where)),
      findMany: jest.fn().mockResolvedValue([]),
      create: jest.fn(async ({ data }: { data: Row }) => {
        payments.push({ createdAt: new Date(), ...data });
        return { ...data };
      }),
      update: jest.fn(async ({ where, data }: { where: { id: string }; data: Where }) => {
        const row = payments.find((r) => r.id === where.id);
        if (!row) throw new Error('not found');
        Object.assign(row, data);
        return { ...row };
      }),
      // Atômico como o UPDATE ... WHERE status do Postgres: só quem ainda vê o status esperado vence.
      updateMany: jest.fn(async ({ where, data }: { where: Where; data: Where }) => {
        const hit = payments.filter((r) => matches(r, where));
        hit.forEach((r) => Object.assign(r, data));
        return { count: hit.length };
      }),
    },
    auditLog: {
      create: jest.fn(async ({ data }: { data: Audit }) => {
        audits.push(data);
      }),
      findFirst: jest.fn(
        async ({ where }: { where: Where }) => audits.find((a) => matches(a, where)) ?? null,
      ),
    },
    // Trava de linha (SELECT ... FOR UPDATE): o fake serializa tudo, então só registra a chamada.
    $queryRaw: jest.fn(),
    // Rollback de verdade: se o callback lança, o estado volta ao snapshot. O `tx` é um objeto distinto do
    // `prisma` e o `$executeRaw` dele modela `pg_advisory_xact_lock`: lock por chave, liberado só quando a
    // transação termina (commit ou rollback), como no Postgres.
    $transaction: jest.fn(async (cb: (tx: unknown) => Promise<unknown>) => {
      const snapshot = {
        events: new Map([...events].map(([k, v]) => [k, { ...v }])),
        payments: payments.map((p) => ({ ...p })),
        audits: [...audits],
      };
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
        ({ events, payments, audits } = snapshot);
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
    /** Payment PENDING de plano, como o checkout grava. */
    seedCheckout: (overrides: Where = {}) => {
      const id = String(overrides.id ?? PAYMENT_ID);
      const row: Row = {
        id,
        userId: 'user-1',
        provider: 'mercadopago',
        planId: PLAN.id,
        kind: 'PLAN',
        status: 'PENDING',
        amount: 99,
        amountInMinor: 9900,
        currency: 'brl',
        externalReference: `pending:${id}`,
        providerPaymentIntentId: null,
        confirmedAt: null,
        expiresAt: null,
        createdAt: new Date('2026-11-10T12:00:00Z'),
        ...overrides,
      };
      payments.push(row);
      return row;
    },
    getEvent: (externalEventId: string) =>
      events.get(eventKey({ provider: 'mercadopago', externalEventId })),
    getPayment: (id = PAYMENT_ID) => payments.find((r) => r.id === id),
    getAudits: () => audits,
    auditActions: () => audits.map((a) => a.action),
    eventCount: () => events.size,
  };
}

export async function buildWebhookService(overrides: { realProvider?: boolean } = {}) {
  const fake = createFakePrisma();
  const config: Record<string, unknown> = {
    ...(overrides.realProvider && {
      MERCADOPAGO_ACCESS_TOKEN: MP_ACCESS_TOKEN,
      MERCADOPAGO_WEBHOOK_SECRET: MP_WEBHOOK_SECRET,
    }),
  };
  const configService = { get: jest.fn((key: string) => config[key]) } as unknown as ConfigService;
  // `realProvider`: o MercadoPagoProvider verdadeiro (assinatura e consulta à API), em vez do dublê.
  const provider = overrides.realProvider
    ? new MercadoPagoProvider(configService)
    : {
        name: 'mercadopago',
        createCheckout: jest.fn(),
        parseNotification: jest.fn(),
        findApprovedPayment: jest.fn(),
      };
  const registry = new PaymentProviderRegistry([provider as unknown as PaymentProvider]);
  registry.onModuleInit();

  const referrals = { referralDiscountFor: jest.fn(), recordConversion: jest.fn() };
  const planAccess = { revokePaidPlan: jest.fn() };
  const mailService = {
    sendPaymentApprovedEmail: jest.fn(),
    sendPlanChangedEmail: jest.fn(),
    sendPaymentFailedEmail: jest.fn(),
    sendPaymentAlertEmail: jest.fn(),
  };

  const moduleRef = await Test.createTestingModule({
    providers: [
      PaymentsService,
      { provide: PrismaService, useValue: fake.prisma },
      { provide: ReferralsService, useValue: referrals },
      { provide: PlanAccessService, useValue: planAccess },
      { provide: MailService, useValue: mailService },
      { provide: ConfigService, useValue: configService },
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
  const service = moduleRef.get(PaymentsService);
  const providerMock = provider as unknown as {
    createCheckout: jest.Mock;
    parseNotification: jest.Mock;
    findApprovedPayment: jest.Mock;
  };

  return {
    ...fake,
    service,
    provider: providerMock,
    /** Entrega uma notificação cujo pagamento, consultado no provedor, está no estado `event`. */
    deliver: (event: PaymentEvent | null = paymentEvent()) => {
      providerMock.parseNotification.mockResolvedValue(event);
      return service.handleWebhook({ headers: {}, query: {} });
    },
    config,
    referrals,
    planAccess,
    mailService,
  };
}
