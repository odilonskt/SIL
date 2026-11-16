import { ForbiddenException, ServiceUnavailableException, ValidationPipe } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client';
import {
  consumePublicationPack,
  getPublicationPackBalance,
} from '../shared/plan-access/publication-pack';
import { CreatePublicationPackCheckoutDto } from './dto/create-publication-pack-checkout.dto';
import { NormalizedPaymentEvent } from './interfaces/payment-provider.interface';
import { buildWebhookService } from './payments.webhook-test-utils';
import { getPublicationPackOffer, PUBLICATION_PACK_OFFERS } from './utils/publication-pack-offer';

// Compra do pacote de posts extras (#557, BR-PAY-021): checkout com valor e quantidade do servidor, crédito no
// webhook confirmado (idempotente), estorno/disputa revogando só o saldo restante e isolamento entre pagamento de
// plano e de pacote. Prisma em memória (sem banco real).

type Row = Record<string, unknown> & { id: string };
type Ctx = Awaited<ReturnType<typeof buildWebhookService>>;

const USER = 'user-1';
const OTHER_USER = 'user-2';
const PAYMENT_ID = '11111111-1111-4111-8111-111111111111';
const PLAN_PAYMENT_ID = '33333333-3333-4333-8333-333333333333';
const SESSION = 'cs_test_pack';
const INTENT = 'pi_pack';
const IP = '203.0.113.7';

function matches(row: Row, where: Record<string, unknown>): boolean {
  return Object.entries(where).every(([key, cond]) => {
    if (key === 'OR') return (cond as Array<Record<string, unknown>>).some((w) => matches(row, w));
    const value = row[key];
    if (cond !== null && typeof cond === 'object' && !(cond instanceof Date)) {
      const c = cond as Record<string, unknown>;
      if ('in' in c) return (c.in as unknown[]).includes(value);
      if ('not' in c) return value !== c.not;
      if ('gt' in c)
        return value instanceof Date
          ? value > (c.gt as Date)
          : (value as number) > (c.gt as number);
      if ('lt' in c) return value instanceof Date && value < (c.lt as Date);
    }
    return (value ?? null) === (cond ?? null);
  });
}

function attachDb(ctx: Ctx) {
  const rows: Row[] = [];
  const credits: Row[] = [];
  const audits: Array<{ action: string; entityId?: string; userId?: string }> = [];
  const p = ctx.prisma.payment;
  p.findUnique.mockImplementation(async ({ where }: { where: Record<string, unknown> }) => {
    const row = rows.find((r) => matches(r, where));
    return row ? { ...row } : null;
  });
  p.findFirst.mockImplementation(async ({ where }: { where: Record<string, unknown> }) => {
    const row = rows.find((r) => matches(r, where));
    return row ? { ...row } : null;
  });
  p.updateMany.mockImplementation(
    async ({ where, data }: { where: Record<string, unknown>; data: Record<string, unknown> }) => {
      const hit = rows.filter((r) => matches(r, where));
      hit.forEach((r) => Object.assign(r, data));
      return { count: hit.length };
    },
  );
  const paymentCreate = jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
    rows.push({ createdAt: new Date(), ...data } as unknown as Row);
  });
  (p as unknown as { create: jest.Mock }).create = paymentCreate;
  p.update.mockImplementation(
    async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
      const row = rows.find((r) => r.id === where.id);
      if (!row) throw new Error('not found');
      Object.assign(row, data);
      return { ...row };
    },
  );
  ctx.prisma.auditLog.create.mockImplementation(
    async ({ data }: { data: { action: string; entityId?: string; userId?: string } }) => {
      audits.push(data);
    },
  );
  (ctx.prisma.auditLog as unknown as { findFirst: jest.Mock }).findFirst = jest.fn(
    async ({ where }: { where: { action: string; entityId: string } }) =>
      audits.find((a) => a.action === where.action && a.entityId === where.entityId) ?? null,
  );
  // Saldo em memória com a semântica do Prisma que o módulo de pacote usa (inclusive o P2002 do paymentId).
  (ctx.prisma as unknown as { publicationPackCredit: unknown }).publicationPackCredit = {
    create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
      if (data.paymentId && credits.some((c) => c.paymentId === data.paymentId)) {
        throw new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
          code: 'P2002',
          clientVersion: 'test',
        });
      }
      credits.push({ id: `credit-${credits.length + 1}`, revokedQuantity: 0, ...data });
    }),
    findFirst: jest.fn(async ({ where }: { where: Record<string, unknown> }) => {
      const hit = credits.filter((c) => matches(c, where));
      hit.sort((a, b) => (a.expiresAt as Date).getTime() - (b.expiresAt as Date).getTime());
      return hit[0]
        ? {
            id: hit[0].id,
            remaining: hit[0].remaining,
            revokedQuantity: hit[0].revokedQuantity,
          }
        : null;
    }),
    updateMany: jest.fn(
      async ({
        where,
        data,
      }: {
        where: Record<string, unknown>;
        data: Record<string, unknown>;
      }) => {
        const hit = credits.filter((c) => matches(c, where));
        type Change = number | { decrement?: number; increment?: number };
        const apply = (current: number, change: Change | undefined): number => {
          if (change === undefined) return current;
          if (typeof change === 'number') return change;
          return current - (change.decrement ?? 0) + (change.increment ?? 0);
        };
        hit.forEach((c) => {
          c.remaining = apply(c.remaining as number, data.remaining as Change | undefined);
          c.revokedQuantity = apply(
            c.revokedQuantity as number,
            data.revokedQuantity as Change | undefined,
          );
        });
        return { count: hit.length };
      },
    ),
    aggregate: jest.fn(async ({ where }: { where: Record<string, unknown> }) => ({
      _sum: {
        remaining: credits
          .filter((c) => matches(c, where))
          .reduce((n, c) => n + (c.remaining as number), 0),
      },
    })),
  };
  const packDb = ctx.prisma as unknown as Parameters<typeof getPublicationPackBalance>[0];
  return {
    packDb,
    credits,
    audits,
    paymentCreate,
    add: (row: Partial<Row> = {}) => {
      const full: Row = {
        id: PAYMENT_ID,
        userId: USER,
        provider: 'stripe',
        externalReference: `pending:${PAYMENT_ID}`,
        amount: 59,
        amountInMinor: 5900,
        currency: 'brl',
        planId: null,
        kind: 'PUBLICATION_PACK',
        packQuantity: 250,
        packOfferId: 'pack_250_12m',
        status: 'PENDING',
        createdAt: new Date('2026-11-10T12:00:00Z'),
        confirmedAt: null,
        expiresAt: null,
        providerPaymentIntentId: null,
        ...row,
      };
      rows.push(full);
      return full;
    },
    get: (id = PAYMENT_ID) => rows.find((r) => r.id === id),
  };
}

const event = (overrides: Partial<NormalizedPaymentEvent> = {}): NormalizedPaymentEvent => ({
  externalEventId: 'evt_1',
  eventType: 'checkout.session.completed',
  status: 'CONFIRMED',
  paymentId: PAYMENT_ID,
  externalReference: null,
  paymentExternalReference: SESSION,
  providerPaymentIntentId: INTENT,
  currency: 'brl',
  amountInMinor: 5900,
  ...overrides,
});

const reversed = (kind: 'refunded' | 'charged_back', id = 'evt_r'): NormalizedPaymentEvent =>
  event({
    externalEventId: id,
    eventType: kind === 'refunded' ? 'charge.refunded' : 'charge.dispute.created',
    status: 'REVERSED',
    reversalKind: kind,
    paymentId: null,
    paymentExternalReference: id,
  });

describe('Pacote de posts extras (#557, BR-PAY-021)', () => {
  let ctx: Ctx;
  let db: ReturnType<typeof attachDb>;
  const deliver = (e: NormalizedPaymentEvent) => {
    ctx.stripeProvider.parseWebhookEvent.mockResolvedValue(e);
    return ctx.service.handleStripeWebhook(Buffer.from('{}'), 'sig');
  };
  const actions = () => db.audits.map((a) => a.action);
  const confirmedPack = (row: Partial<Row> = {}) =>
    db.add({
      status: 'CONFIRMED',
      externalReference: SESSION,
      providerPaymentIntentId: INTENT,
      confirmedAt: new Date('2026-11-10T12:05:00Z'),
      ...row,
    });

  beforeEach(async () => {
    ctx = await buildWebhookService();
    db = attachDb(ctx);
    (ctx.planAccess as unknown as { assertUserActive: jest.Mock }).assertUserActive = jest.fn();
    (
      ctx.planAccess as unknown as { assertCanBuyPublicationPack: jest.Mock }
    ).assertCanBuyPublicationPack = jest.fn();
    ctx.prisma.subscription.findUnique.mockResolvedValue({ planId: 'plan-1' });
  });

  describe('oferta', () => {
    it('12 meses: 250 posts por R$ 59,00 em BRL (decisão do dono, 2026-11-16)', () => {
      expect(PUBLICATION_PACK_OFFERS.pack_250_12m).toMatchObject({
        quantity: 250,
        validity: 'months12',
        priceInMinor: 5900,
        currency: 'brl',
      });
    });

    it('1 mês: preço NÃO definido pelo dono (nulo, nunca inventado)', () => {
      expect(PUBLICATION_PACK_OFFERS.pack_250_1m).toMatchObject({
        quantity: 250,
        validity: 'months1',
        priceInMinor: null,
      });
    });

    it('id desconhecido não resolve oferta', () => {
      expect(getPublicationPackOffer('pack_9999')).toBeNull();
      expect(getPublicationPackOffer('__proto__')).toBeNull();
      expect(getPublicationPackOffer(null)).toBeNull();
    });
  });

  describe('checkout', () => {
    beforeEach(() => {
      ctx.stripeProvider.createCheckout.mockResolvedValue({
        checkoutUrl: 'https://stripe.test/c/1',
      });
    });

    it('grava o Payment PENDING com tipo, quantidade e valor do servidor e usa o usuário e o IP recebidos', async () => {
      const result = await ctx.service.createPublicationPackCheckout(USER, 'pack_250_12m', IP);

      expect(result.checkoutUrl).toBe('https://stripe.test/c/1');
      expect(result.transactionId).toEqual(expect.any(String));
      const data = db.paymentCreate.mock.calls[0][0].data as Record<string, unknown>;
      expect(data).toMatchObject({
        id: result.transactionId,
        userId: USER,
        provider: 'stripe',
        kind: 'PUBLICATION_PACK',
        packQuantity: 250,
        packOfferId: 'pack_250_12m',
        amountInMinor: 5900,
        amount: 59,
        currency: 'brl',
        status: 'PENDING',
        ipAddress: IP,
      });
      expect(data.planId).toBeUndefined();
      expect(data.expiresAt).toBeInstanceOf(Date);
      expect(data.externalReference).toBe(`pending:${result.transactionId}`);
    });

    it('a Stripe recebe valor avulso do servidor (sem Price de catálogo, sem desconto de indicação)', async () => {
      const { transactionId } = await ctx.service.createPublicationPackCheckout(
        USER,
        'pack_250_12m',
        IP,
      );

      const params = ctx.stripeProvider.createCheckout.mock.calls[0][0];
      expect(params).toMatchObject({
        amount: 5900,
        currency: 'brl',
        userId: USER,
        paymentId: transactionId,
        externalReference: `${USER}:pack:${transactionId}`,
      });
      expect(params.priceLookupKey).toBeUndefined();
      expect(params.planId).toBeUndefined();
      expect(ctx.referrals.referralDiscountFor).not.toHaveBeenCalled();
    });

    it('usuário inativo: recusa antes de gravar qualquer coisa ou chamar a Stripe', async () => {
      (ctx.planAccess as unknown as { assertUserActive: jest.Mock }).assertUserActive = jest
        .fn()
        .mockRejectedValue(new Error('Usuário inativo'));

      await expect(
        ctx.service.createPublicationPackCheckout(USER, 'pack_250_12m', IP),
      ).rejects.toThrow('Usuário inativo');
      expect(db.paymentCreate).not.toHaveBeenCalled();
      expect(ctx.stripeProvider.createCheckout).not.toHaveBeenCalled();
    });

    it('plano que não usaria o pacote (sem automação ou sem limite): recusa antes de gravar ou cobrar', async () => {
      (
        ctx.planAccess as unknown as { assertCanBuyPublicationPack: jest.Mock }
      ).assertCanBuyPublicationPack = jest
        .fn()
        .mockRejectedValue(new ForbiddenException('plano sem automação'));

      await expect(
        ctx.service.createPublicationPackCheckout(USER, 'pack_250_12m', IP),
      ).rejects.toThrow(ForbiddenException);
      expect(db.paymentCreate).not.toHaveBeenCalled();
      expect(ctx.stripeProvider.createCheckout).not.toHaveBeenCalled();
    });

    it('a Stripe recusou: o Payment vira FAILED (não fica PENDING) e o erro sobe', async () => {
      ctx.stripeProvider.createCheckout.mockRejectedValue(new ServiceUnavailableException('fora'));

      await expect(
        ctx.service.createPublicationPackCheckout(USER, 'pack_250_12m', IP),
      ).rejects.toThrow('fora');
      const created = db.paymentCreate.mock.calls[0][0].data as { id: string };
      expect(db.get(created.id)?.status).toBe('FAILED');
    });

    it('oferta de 1 mês sem preço definido: recusa com "oferta indisponível", sem gravar nem chamar a Stripe', async () => {
      await expect(
        ctx.service.createPublicationPackCheckout(USER, 'pack_250_1m', IP),
      ).rejects.toThrow('Oferta indisponível');
      expect(db.paymentCreate).not.toHaveBeenCalled();
      expect(ctx.stripeProvider.createCheckout).not.toHaveBeenCalled();
    });

    it('oferta inexistente (ignora a validação do DTO): 400 sem gravar nada', async () => {
      await expect(
        ctx.service.createPublicationPackCheckout(USER, 'pack_x' as 'pack_250_12m', IP),
      ).rejects.toThrow('Oferta de pacote inválida');
      expect(db.paymentCreate).not.toHaveBeenCalled();
    });

    it('o corpo traz só offerId: oferta fora da lista, quantidade, valor, validade ou usuário dão 400', async () => {
      const pipe = new ValidationPipe({
        whitelist: true,
        transform: true,
        forbidNonWhitelisted: true,
      });
      const metadata = { type: 'body' as const, metatype: CreatePublicationPackCheckoutDto };

      await expect(pipe.transform({ offerId: 'pack_250_12m' }, metadata)).resolves.toBeInstanceOf(
        CreatePublicationPackCheckoutDto,
      );
      const valid = { offerId: 'pack_250_12m' };
      for (const body of [
        {},
        { offerId: 'pack_999' },
        { ...valid, quantity: 9999 },
        { ...valid, amount: 1 },
        { ...valid, validity: 'months12' },
        { ...valid, userId: OTHER_USER },
        { ...valid, currency: 'usd' },
      ]) {
        await expect(pipe.transform(body, metadata)).rejects.toThrow();
      }
    });
  });

  describe('webhook confirmado', () => {
    it('credita a quantidade GRAVADA no checkout, com validade de 12 meses, na mesma transação que confirma', async () => {
      db.add();

      const result = await deliver(event());

      expect(result).toEqual({ received: true, duplicate: false });
      expect(db.get()).toMatchObject({
        status: 'CONFIRMED',
        externalReference: SESSION,
        providerPaymentIntentId: INTENT,
      });
      expect(db.credits).toHaveLength(1);
      expect(db.credits[0]).toMatchObject({
        userId: USER,
        quantity: 250,
        remaining: 250,
        paymentId: PAYMENT_ID,
      });
      const confirmedAt = db.get()?.confirmedAt as Date;
      expect((db.credits[0].expiresAt as Date).getUTCFullYear()).toBe(
        confirmedAt.getUTCFullYear() + 1,
      );
      expect(actions()).toContain('PUBLICATION_PACK_GRANTED');
      expect(await getPublicationPackBalance(db.packDb, USER)).toBe(250);
    });

    it('a validade vem da oferta gravada na linha: pack_250_1m vence em 1 mês, não em 12', async () => {
      db.add({ packOfferId: 'pack_250_1m' });

      await deliver(event());

      const expiresAt = db.credits[0].expiresAt as Date;
      const confirmedAt = db.get()?.confirmedAt as Date;
      const days = (expiresAt.getTime() - confirmedAt.getTime()) / 86_400_000;
      expect(days).toBeGreaterThanOrEqual(28);
      expect(days).toBeLessThanOrEqual(31);
    });

    it('oferta gravada desconhecida (linha adulterada ou de versão futura): não credita e audita', async () => {
      db.add({ packOfferId: 'pack_inexistente' });

      await deliver(event());

      expect(db.credits).toHaveLength(0);
      expect(actions()).toContain('PAYMENT_UNMATCHED_REFERENCE');
    });

    it('o evento não influencia a validade: metadado da Stripe (ex.: validade) é ignorado', async () => {
      db.add();

      await deliver({
        ...event(),
        validity: 'months1',
        packOfferId: 'pack_250_1m',
      } as NormalizedPaymentEvent);

      const expiresAt = db.credits[0].expiresAt as Date;
      expect(expiresAt.getUTCFullYear()).toBe((db.get()?.confirmedAt as Date).getUTCFullYear() + 1);
    });

    it('não ativa nem troca assinatura, não confirma como plano e não registra conversão de indicação', async () => {
      db.add();

      await deliver(event());

      expect(ctx.prisma.subscription.upsert).not.toHaveBeenCalled();
      expect(ctx.prisma.plan.findUnique).not.toHaveBeenCalled();
      expect(ctx.referrals.recordConversion).not.toHaveBeenCalled();
      expect(actions()).not.toContain('PAYMENT_CONFIRMED');
    });

    it('reentrega do mesmo evento: duplicate e um único crédito', async () => {
      db.add();
      await deliver(event());

      const again = await deliver(event());

      expect(again).toEqual({ received: true, duplicate: true });
      expect(db.credits).toHaveLength(1);
    });

    it('outro evento do mesmo pagamento (async_payment_succeeded depois do completed): continua um crédito só', async () => {
      db.add();
      await deliver(event());

      await deliver(
        event({ externalEventId: 'evt_2', eventType: 'checkout.session.async_payment_succeeded' }),
      );

      expect(db.credits).toHaveLength(1);
      expect(db.credits[0].remaining).toBe(250);
    });

    it('entregas simultâneas: um crédito só', async () => {
      db.add();

      await Promise.all([deliver(event()), deliver(event())]);

      expect(db.credits).toHaveLength(1);
    });

    it('valor divergente: não credita, Payment FAILED e auditoria PAYMENT_AMOUNT_MISMATCH', async () => {
      db.add();

      await deliver(event({ amountInMinor: 100 }));

      expect(db.credits).toHaveLength(0);
      expect(db.get()?.status).toBe('FAILED');
      expect(actions()).toContain('PAYMENT_AMOUNT_MISMATCH');
    });

    it('moeda divergente: não credita', async () => {
      db.add();

      await deliver(event({ currency: 'usd' }));

      expect(db.credits).toHaveLength(0);
      expect(db.get()?.status).toBe('FAILED');
    });

    it('pacote sem quantidade gravada (linha corrompida): não credita e audita sem reentrega infinita', async () => {
      db.add({ packQuantity: null });

      const result = await deliver(event());

      expect(result).toEqual({ received: true, duplicate: false });
      expect(db.credits).toHaveLength(0);
      expect(db.get()?.status).toBe('PENDING');
      expect(actions()).toContain('PAYMENT_UNMATCHED_REFERENCE');
    });

    it('referência composta de outro usuário não credita o pacote de quem pagou', async () => {
      db.add();

      await deliver(
        event({
          paymentId: null,
          externalReference: `${OTHER_USER}:pack:${PAYMENT_ID}`,
          providerPaymentIntentId: null,
        }),
      );

      expect(db.credits).toHaveLength(0);
      expect(actions()).toContain('PAYMENT_UNMATCHED_REFERENCE');
    });

    it('o saldo vai para o dono do Payment (userId gravado), nunca para outro usuário', async () => {
      db.add();

      await deliver(event());

      expect(await getPublicationPackBalance(db.packDb, OTHER_USER)).toBe(0);
      expect(await getPublicationPackBalance(db.packDb, USER)).toBe(250);
    });

    it('pagamento tardio: EXPIRED + confirmação válida credita', async () => {
      db.add({ status: 'EXPIRED' });

      await deliver(event());

      expect(db.get()?.status).toBe('CONFIRMED');
      expect(db.credits).toHaveLength(1);
    });

    it('confirmação de pacote já REFUNDED não recria o saldo', async () => {
      db.add({ status: 'REFUNDED', externalReference: SESSION });

      await deliver(event());

      expect(db.credits).toHaveLength(0);
    });

    it('checkout expirado ou falho: nunca credita', async () => {
      db.add();

      await deliver(event({ externalEventId: 'evt_x', status: 'EXPIRED' }));

      expect(db.credits).toHaveLength(0);
      expect(db.get()?.status).toBe('EXPIRED');
    });
  });

  describe('estorno e disputa', () => {
    const grantFor = async () => {
      db.add();
      await deliver(event({ externalEventId: 'evt_grant' }));
    };

    it('charge.refunded total: zera o saldo restante; o que já foi gasto não volta', async () => {
      confirmedPack({ status: 'PENDING', externalReference: `pending:${PAYMENT_ID}` });
      await deliver(event());
      for (let i = 0; i < 10; i += 1) {
        expect(await consumePublicationPack(db.packDb, USER)).toBe(true);
      }
      expect(await getPublicationPackBalance(db.packDb, USER)).toBe(240);

      await deliver(reversed('refunded'));

      expect(db.get()?.status).toBe('REFUNDED');
      expect(db.credits[0].remaining).toBe(0);
      expect(await getPublicationPackBalance(db.packDb, USER)).toBe(0);
      expect(await consumePublicationPack(db.packDb, USER)).toBe(false);
      expect(actions()).toEqual(
        expect.arrayContaining(['PAYMENT_REFUNDED', 'PUBLICATION_PACK_REVOKED']),
      );
    });

    it('estorno de pacote não toca em assinatura nem rebaixa o plano', async () => {
      db.add();
      await deliver(event());

      await deliver(reversed('refunded'));

      expect(ctx.planAccess.revokePaidPlan).not.toHaveBeenCalled();
      expect(ctx.prisma.subscription.upsert).not.toHaveBeenCalled();
    });

    it('charge.dispute.created: revoga o saldo na abertura (PAYMENT_CHARGED_BACK)', async () => {
      db.add();
      await deliver(event());

      await deliver(reversed('charged_back'));

      expect(db.get()?.status).toBe('REFUNDED');
      expect(await getPublicationPackBalance(db.packDb, USER)).toBe(0);
      expect(actions()).toContain('PAYMENT_CHARGED_BACK');
    });

    it('disputa e estorno do mesmo pagamento: revoga e audita uma única vez', async () => {
      db.add();
      await deliver(event());

      await deliver(reversed('charged_back', 'evt_d'));
      await deliver(reversed('refunded', 'evt_r'));

      expect(actions().filter((a) => a === 'PUBLICATION_PACK_REVOKED')).toHaveLength(1);
      expect(actions().filter((a) => a === 'PAYMENT_REFUNDED')).toHaveLength(0);
    });

    it('reentrega do estorno: sem efeito repetido', async () => {
      db.add();
      await deliver(event());
      await deliver(reversed('refunded'));

      const again = await deliver(reversed('refunded'));

      expect(again.duplicate).toBe(true);
      expect(actions().filter((a) => a === 'PUBLICATION_PACK_REVOKED')).toHaveLength(1);
    });

    it('disputa ganha: devolve só o saldo que sobrava e o pagamento volta a CONFIRMED', async () => {
      db.add();
      await deliver(event());
      // 70 posts do pacote de 250 já foram publicados antes da disputa.
      db.credits[0].remaining = 180;
      await deliver(reversed('charged_back', 'evt_d'));
      expect(await getPublicationPackBalance(db.packDb, USER)).toBe(0);

      await deliver(
        event({
          externalEventId: 'evt_won',
          eventType: 'charge.dispute.closed',
          status: 'RESTORED',
          paymentId: null,
        }),
      );

      expect(db.get()?.status).toBe('CONFIRMED');
      expect(db.credits).toHaveLength(1);
      expect(db.credits[0].remaining).toBe(180);
      expect(db.credits[0].revokedQuantity).toBe(0);
      expect(await getPublicationPackBalance(db.packDb, USER)).toBe(180);
      expect(actions()).toContain('PUBLICATION_PACK_RESTORED');
      expect(ctx.prisma.subscription.upsert).not.toHaveBeenCalled();
    });

    it('disputa ganha reentregue: não devolve duas vezes', async () => {
      db.add();
      await deliver(event());
      db.credits[0].remaining = 180;
      await deliver(reversed('charged_back', 'evt_d'));
      const won = (id: string) =>
        event({
          externalEventId: id,
          eventType: 'charge.dispute.closed',
          status: 'RESTORED',
          paymentId: null,
        });

      await deliver(won('evt_won'));
      await deliver(won('evt_won_2'));

      expect(db.credits[0].remaining).toBe(180);
      expect(actions().filter((a) => a === 'PUBLICATION_PACK_RESTORED')).toHaveLength(1);
    });

    it('disputa ganha depois de um reembolso de verdade: nem auditoria de restauração', async () => {
      db.add();
      await deliver(event());
      await deliver(reversed('refunded'));

      await deliver(
        event({
          externalEventId: 'evt_won',
          eventType: 'charge.dispute.closed',
          status: 'RESTORED',
          paymentId: null,
        }),
      );

      expect(actions()).not.toContain('PUBLICATION_PACK_RESTORED');
      expect(await getPublicationPackBalance(db.packDb, USER)).toBe(0);
    });

    it('estorno antes da confirmação: falha controlada (503) para a Stripe reentregar depois', async () => {
      db.add({ providerPaymentIntentId: INTENT });

      await expect(deliver(reversed('refunded'))).rejects.toThrow(ServiceUnavailableException);
      expect(db.credits).toHaveLength(0);
    });

    it('estorno de PLANO não toca em nenhum saldo de pacote', async () => {
      await grantFor();
      db.add({
        id: PLAN_PAYMENT_ID,
        kind: 'PLAN',
        planId: 'plan-1',
        packQuantity: null,
        status: 'CONFIRMED',
        externalReference: 'cs_test_plan',
        providerPaymentIntentId: 'pi_plan',
        confirmedAt: new Date('2026-11-12T12:00:00Z'),
      });

      await deliver(
        event({
          externalEventId: 'evt_plan_refund',
          eventType: 'charge.refunded',
          status: 'REVERSED',
          reversalKind: 'refunded',
          paymentId: null,
          providerPaymentIntentId: 'pi_plan',
        }),
      );

      expect(db.get(PLAN_PAYMENT_ID)?.status).toBe('REFUNDED');
      expect(ctx.planAccess.revokePaidPlan).toHaveBeenCalledTimes(1);
      expect(db.credits[0].remaining).toBe(250);
      expect(db.get()?.status).toBe('CONFIRMED');
    });

    it('pacote pago DEPOIS do plano não impede o rebaixamento do estorno do plano', async () => {
      db.add({
        id: PLAN_PAYMENT_ID,
        kind: 'PLAN',
        planId: 'plan-1',
        packQuantity: null,
        status: 'CONFIRMED',
        externalReference: 'cs_test_plan',
        providerPaymentIntentId: 'pi_plan',
        confirmedAt: new Date('2026-11-10T12:00:00Z'),
      });
      confirmedPack({ confirmedAt: new Date('2026-11-14T12:00:00Z') });

      await deliver(
        event({
          externalEventId: 'evt_plan_refund',
          eventType: 'charge.refunded',
          status: 'REVERSED',
          reversalKind: 'refunded',
          paymentId: null,
          providerPaymentIntentId: 'pi_plan',
        }),
      );

      expect(ctx.planAccess.revokePaidPlan).toHaveBeenCalledTimes(1);
    });
  });
});
