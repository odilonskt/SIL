import { ForbiddenException, ServiceUnavailableException, ValidationPipe } from '@nestjs/common';
import { Prisma } from '../../../../generated/prisma/client';
import {
  consumePublicationPack,
  getPublicationPackBalance,
} from '../../shared/plan-access/publication-pack';
import { PaymentEvent } from '../domain/payment.ports';
import { getPublicationPackOffer, PUBLICATION_PACK_OFFERS } from '../domain/publication-pack-offer';
import { CreatePublicationPackCheckoutDto } from '../presentation/dto/create-publication-pack-checkout.dto';
import { buildWebhookService } from './payments.webhook-test-utils';

// Compra do pacote de posts extras (#557, BR-PAY-021): checkout com valor e quantidade do servidor, crédito no
// webhook confirmado (idempotente), estorno/disputa revogando só o saldo restante e isolamento entre pagamento de
// plano e de pacote. Prisma em memória (sem banco real).

type Row = Record<string, unknown> & { id: string };
type Ctx = Awaited<ReturnType<typeof buildWebhookService>>;

const USER = 'user-1';
const OTHER_USER = 'user-2';
const PAYMENT_ID = '11111111-1111-4111-8111-111111111111';
const PLAN_PAYMENT_ID = '33333333-3333-4333-8333-333333333333';
// Id do pagamento no Mercado Pago: o do pacote e o de um plano.
const MP_PACK = '2001';
const MP_PLAN = '3001';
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

/** Saldo em memória com a semântica do Prisma que o módulo de pacote usa (inclusive o P2002 do paymentId). */
function attachCredits(ctx: Ctx) {
  const credits: Row[] = [];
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
        ? { id: hit[0].id, remaining: hit[0].remaining, revokedQuantity: hit[0].revokedQuantity }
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
  return {
    packDb: ctx.prisma as unknown as Parameters<typeof getPublicationPackBalance>[0],
    credits,
  };
}

const event = (overrides: Partial<PaymentEvent> = {}): PaymentEvent => ({
  eventId: `${MP_PACK}:approved:accredited`,
  status: 'CONFIRMED',
  providerPaymentId: MP_PACK,
  paymentId: PAYMENT_ID,
  currency: 'brl',
  amountInMinor: 5900,
  ...overrides,
});
const reversed = (kind: 'refunded' | 'charged_back'): PaymentEvent =>
  event({ eventId: `${MP_PACK}:${kind}:x`, status: 'REVERSED', reversalKind: kind });
const won = (id = 'reimbursed') =>
  event({ eventId: `${MP_PACK}:charged_back:${id}`, status: 'RESTORED' });
const planRefund = () =>
  event({
    eventId: `${MP_PLAN}:refunded:x`,
    status: 'REVERSED',
    reversalKind: 'refunded',
    paymentId: null,
    providerPaymentId: MP_PLAN,
  });

describe('Pacote de posts extras (#557, BR-PAY-021)', () => {
  let ctx: Ctx;
  let db: ReturnType<typeof attachCredits>;
  const deliver = (e: PaymentEvent) => ctx.deliver(e);
  const actions = () => ctx.auditActions();
  const planAccess = () =>
    ctx.planAccess as unknown as {
      assertUserActive: jest.Mock;
      assertCanBuyPublicationPack: jest.Mock;
    };
  const add = (row: Record<string, unknown> = {}) =>
    ctx.seedCheckout({
      amount: 59,
      amountInMinor: 5900,
      planId: null,
      kind: 'PUBLICATION_PACK',
      packQuantity: 250,
      packOfferId: 'pack_250_12m',
      ...row,
    });
  const addPlan = (confirmedAt: Date) =>
    add({
      id: PLAN_PAYMENT_ID,
      kind: 'PLAN',
      planId: 'plan-1',
      packQuantity: null,
      status: 'CONFIRMED',
      externalReference: MP_PLAN,
      providerPaymentIntentId: MP_PLAN,
      confirmedAt,
    });

  beforeEach(async () => {
    ctx = await buildWebhookService();
    db = attachCredits(ctx);
    planAccess().assertUserActive = jest.fn();
    planAccess().assertCanBuyPublicationPack = jest.fn();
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
    const buy = (offer: 'pack_250_12m' | 'pack_250_1m' = 'pack_250_12m') =>
      ctx.service.createPublicationPackCheckout(USER, offer, IP);
    const expectNothingSold = () => {
      expect(ctx.prisma.payment.create).not.toHaveBeenCalled();
      expect(ctx.provider.createCheckout).not.toHaveBeenCalled();
    };

    beforeEach(() => {
      ctx.provider.createCheckout.mockResolvedValue({ checkoutUrl: 'https://mp.example/c/1' });
    });

    it('grava o Payment PENDING com tipo, quantidade e valor do servidor e usa o usuário e o IP recebidos', async () => {
      const result = await buy();

      expect(result.checkoutUrl).toBe('https://mp.example/c/1');
      const data = ctx.prisma.payment.create.mock.calls[0][0].data as Record<string, unknown>;
      expect(data).toMatchObject({
        id: result.transactionId,
        userId: USER,
        provider: 'mercadopago',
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

    it('o provedor recebe o valor do servidor, sem desconto de indicação', async () => {
      const { transactionId } = await buy();

      const params = ctx.provider.createCheckout.mock.calls[0][0];
      expect(params).toMatchObject({
        amountInMinor: 5900,
        currency: 'brl',
        paymentId: transactionId,
        payerEmail: 'user@example.com',
      });
      expect(params.successUrl).toContain('/bots?pack=success');
      expect(params.pendingUrl).toContain('/bots?pack=pending');
      expect(ctx.referrals.referralDiscountFor).not.toHaveBeenCalled();
    });

    it('usuário inativo: recusa antes de gravar qualquer coisa', async () => {
      planAccess().assertUserActive.mockRejectedValue(new Error('Usuário inativo'));

      await expect(buy()).rejects.toThrow('Usuário inativo');
      expectNothingSold();
    });

    it('plano que não usaria o pacote: recusa antes de gravar ou cobrar', async () => {
      planAccess().assertCanBuyPublicationPack.mockRejectedValue(
        new ForbiddenException('plano sem automação'),
      );

      await expect(buy()).rejects.toThrow(ForbiddenException);
      expectNothingSold();
    });

    it('o provedor recusou: o Payment vira FAILED (não fica PENDING) e o erro sobe', async () => {
      ctx.provider.createCheckout.mockRejectedValue(new ServiceUnavailableException('fora'));

      await expect(buy()).rejects.toThrow('fora');

      const created = ctx.prisma.payment.create.mock.calls[0][0].data as { id: string };
      expect(ctx.getPayment(created.id)?.status).toBe('FAILED');
    });

    it('oferta sem preço definido ou inexistente: 400 sem gravar nem cobrar', async () => {
      await expect(buy('pack_250_1m')).rejects.toThrow('Oferta indisponível');
      await expect(buy('pack_x' as 'pack_250_12m')).rejects.toThrow('Oferta de pacote inválida');
      expectNothingSold();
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
      add();

      await expect(deliver(event())).resolves.toEqual({ received: true, duplicate: false });

      expect(ctx.getPayment()).toMatchObject({
        status: 'CONFIRMED',
        externalReference: MP_PACK,
        providerPaymentIntentId: MP_PACK,
      });
      expect(db.credits).toHaveLength(1);
      expect(db.credits[0]).toMatchObject({
        userId: USER,
        quantity: 250,
        remaining: 250,
        paymentId: PAYMENT_ID,
      });
      const confirmedAt = ctx.getPayment()?.confirmedAt as Date;
      expect((db.credits[0].expiresAt as Date).getUTCFullYear()).toBe(
        confirmedAt.getUTCFullYear() + 1,
      );
      expect(actions()).toContain('PUBLICATION_PACK_GRANTED');
      expect(await getPublicationPackBalance(db.packDb, USER)).toBe(250);
      expect(await getPublicationPackBalance(db.packDb, OTHER_USER)).toBe(0);
    });

    it('a validade vem da oferta gravada na linha: pack_250_1m vence em 1 mês', async () => {
      add({ packOfferId: 'pack_250_1m' });

      await deliver(event());

      const expiresAt = db.credits[0].expiresAt as Date;
      const confirmedAt = ctx.getPayment()?.confirmedAt as Date;
      const days = (expiresAt.getTime() - confirmedAt.getTime()) / 86_400_000;
      expect(days).toBeGreaterThanOrEqual(28);
      expect(days).toBeLessThanOrEqual(31);
    });

    it.each([
      ['oferta gravada desconhecida', { packOfferId: 'pack_inexistente' }],
      ['sem quantidade gravada', { packQuantity: null }],
    ])('%s: não credita, audita e não pede reentrega', async (_n, row) => {
      add(row);

      await expect(deliver(event())).resolves.toEqual({ received: true, duplicate: false });

      expect(db.credits).toHaveLength(0);
      expect(ctx.getPayment()?.status).toBe('PENDING');
      expect(actions()).toContain('PAYMENT_UNMATCHED_REFERENCE');
    });

    it('não ativa nem troca assinatura nem registra conversão de indicação', async () => {
      add();

      await deliver(event());

      expect(ctx.prisma.subscription.upsert).not.toHaveBeenCalled();
      expect(ctx.prisma.plan.findUnique).not.toHaveBeenCalled();
      expect(ctx.referrals.recordConversion).not.toHaveBeenCalled();
      expect(actions()).not.toContain('PAYMENT_CONFIRMED');
    });

    it('reentrega, outro estado aprovado e entregas simultâneas: um único crédito', async () => {
      add();
      await Promise.all([deliver(event()), deliver(event())]);

      await expect(deliver(event())).resolves.toEqual({ received: true, duplicate: true });
      await deliver(event({ eventId: `${MP_PACK}:approved:partially_refunded` }));

      expect(db.credits).toHaveLength(1);
      expect(db.credits[0].remaining).toBe(250);
    });

    it.each([
      ['valor', { amountInMinor: 100 }],
      ['moeda', { currency: 'usd' }],
    ])('%s divergente: não credita, Payment FAILED', async (_n, overrides) => {
      add();

      await deliver(event(overrides));

      expect(db.credits).toHaveLength(0);
      expect(ctx.getPayment()?.status).toBe('FAILED');
      expect(actions()).toContain('PAYMENT_AMOUNT_MISMATCH');
    });

    it('pagamento tardio: EXPIRED + confirmação válida credita', async () => {
      add({ status: 'EXPIRED' });

      await deliver(event());

      expect(ctx.getPayment()?.status).toBe('CONFIRMED');
      expect(db.credits).toHaveLength(1);
    });

    it('pacote já REFUNDED não recria o saldo; recusa nunca credita', async () => {
      add({ status: 'REFUNDED', externalReference: MP_PACK });
      await deliver(event());

      expect(db.credits).toHaveLength(0);
    });
  });

  describe('estorno e disputa', () => {
    const bought = async () => {
      add();
      await deliver(event());
    };

    it('reembolso total: zera o saldo restante; o que já foi gasto não volta; plano intocado', async () => {
      await bought();
      for (let i = 0; i < 10; i += 1) {
        expect(await consumePublicationPack(db.packDb, USER)).toBe(true);
      }
      expect(await getPublicationPackBalance(db.packDb, USER)).toBe(240);

      await deliver(reversed('refunded'));

      expect(ctx.getPayment()?.status).toBe('REFUNDED');
      expect(await getPublicationPackBalance(db.packDb, USER)).toBe(0);
      expect(await consumePublicationPack(db.packDb, USER)).toBe(false);
      expect(actions()).toEqual(
        expect.arrayContaining(['PAYMENT_REFUNDED', 'PUBLICATION_PACK_REVOKED']),
      );
      expect(ctx.planAccess.revokePaidPlan).not.toHaveBeenCalled();
      expect(ctx.prisma.subscription.upsert).not.toHaveBeenCalled();
    });

    it('chargeback e depois reembolso: revoga e audita uma única vez', async () => {
      await bought();

      await deliver(reversed('charged_back'));
      await deliver(reversed('refunded'));
      await deliver(reversed('refunded'));

      expect(await getPublicationPackBalance(db.packDb, USER)).toBe(0);
      expect(actions().filter((a) => a === 'PUBLICATION_PACK_REVOKED')).toHaveLength(1);
      expect(actions()).toContain('PAYMENT_CHARGED_BACK');
      expect(actions()).not.toContain('PAYMENT_REFUNDED');
    });

    it('disputa ganha: devolve só o saldo que sobrava, uma vez', async () => {
      await bought();
      db.credits[0].remaining = 180;
      await deliver(reversed('charged_back'));

      await deliver(won());
      await deliver(won('reimbursed-2'));

      expect(ctx.getPayment()?.status).toBe('CONFIRMED');
      expect(db.credits).toHaveLength(1);
      expect(db.credits[0]).toMatchObject({ remaining: 180, revokedQuantity: 0 });
      expect(actions().filter((a) => a === 'PUBLICATION_PACK_RESTORED')).toHaveLength(1);
    });

    it('disputa ganha depois de um reembolso de verdade: nada é restaurado', async () => {
      await bought();
      await deliver(reversed('refunded'));

      await deliver(won());

      expect(actions()).not.toContain('PUBLICATION_PACK_RESTORED');
      expect(await getPublicationPackBalance(db.packDb, USER)).toBe(0);
    });

    it('estorno processado antes da confirmação: o aprovado atrasado não credita', async () => {
      add();

      await deliver(reversed('refunded'));
      await deliver(event());

      expect(db.credits).toHaveLength(0);
    });

    it('estorno de PLANO não toca em nenhum saldo de pacote', async () => {
      await bought();
      addPlan(new Date('2099-01-01T00:00:00Z'));

      await deliver(planRefund());

      expect(ctx.getPayment(PLAN_PAYMENT_ID)?.status).toBe('REFUNDED');
      expect(ctx.planAccess.revokePaidPlan).toHaveBeenCalledTimes(1);
      expect(db.credits[0].remaining).toBe(250);
      expect(ctx.getPayment()?.status).toBe('CONFIRMED');
    });

    it('pacote pago DEPOIS do plano não impede o rebaixamento do estorno do plano', async () => {
      addPlan(new Date('2026-11-10T12:00:00Z'));
      await bought();

      await deliver(planRefund());

      expect(ctx.planAccess.revokePaidPlan).toHaveBeenCalledTimes(1);
    });
  });
});
