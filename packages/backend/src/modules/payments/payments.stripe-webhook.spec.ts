import { ServiceUnavailableException } from '@nestjs/common';
import { NormalizedPaymentEvent } from './interfaces/payment-provider.interface';
import { buildWebhookService } from './payments.webhook-test-utils';

// Fluxo Stripe de ponta a ponta no service (provider mockado, banco em memória): idempotência, validação de
// valor e moeda contra o Payment gravado, expiração, estorno, disputa e eventos fora de ordem.

type Row = Record<string, unknown> & { id: string };
type Ctx = Awaited<ReturnType<typeof buildWebhookService>>;

const USER = 'user-1';
const PLAN = { id: 'plan-1', billingCycle: 'MONTHLY', priceInCents: 1990 };
const PAYMENT_ID = '11111111-1111-4111-8111-111111111111';
const SESSION = 'cs_test_1';
const INTENT = 'pi_1';

/** Matcher mínimo do `where` do Prisma usado pelo service: igualdade, in, not, gt, lt e OR. */
function matches(row: Row, where: Record<string, unknown>): boolean {
  return Object.entries(where).every(([key, cond]) => {
    if (key === 'OR') return (cond as Array<Record<string, unknown>>).some((w) => matches(row, w));
    const value = row[key];
    if (cond !== null && typeof cond === 'object' && !(cond instanceof Date)) {
      const c = cond as Record<string, unknown>;
      if ('in' in c) return (c.in as unknown[]).includes(value);
      if ('not' in c) return value !== c.not;
      if ('gt' in c) return value instanceof Date && value > (c.gt as Date);
      if ('lt' in c) return value instanceof Date && value < (c.lt as Date);
    }
    return (value ?? null) === (cond ?? null);
  });
}

function attachPaymentDb(ctx: Ctx) {
  const rows: Row[] = [];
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
  ctx.prisma.auditLog.create.mockImplementation(
    async ({ data }: { data: { action: string; entityId?: string; userId?: string } }) => {
      audits.push(data);
    },
  );
  (ctx.prisma.auditLog as unknown as { findFirst: jest.Mock }).findFirst = jest.fn(
    async ({ where }: { where: { action: string; entityId: string } }) =>
      audits.find((a) => a.action === where.action && a.entityId === where.entityId) ?? null,
  );
  ctx.prisma.plan.findUnique.mockResolvedValue(PLAN);
  ctx.prisma.subscription.findUnique.mockResolvedValue({ planId: PLAN.id });
  return {
    add: (row: Partial<Row>) => {
      const full: Row = {
        id: PAYMENT_ID,
        userId: USER,
        provider: 'stripe',
        externalReference: `pending:${PAYMENT_ID}`,
        amount: 19.9,
        amountInMinor: 1990,
        currency: 'usd',
        planId: PLAN.id,
        kind: 'PLAN',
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
    audits,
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
  currency: 'usd',
  amountInMinor: 1990,
  ...overrides,
});

describe('PaymentsService webhook da Stripe', () => {
  let ctx: Ctx;
  let db: ReturnType<typeof attachPaymentDb>;
  const deliver = (e: NormalizedPaymentEvent) => {
    ctx.stripeProvider.parseWebhookEvent.mockResolvedValue(e);
    return ctx.service.handleStripeWebhook(Buffer.from('{}'), 'sig');
  };

  beforeEach(async () => {
    ctx = await buildWebhookService();
    db = attachPaymentDb(ctx);
  });

  describe('confirmação', () => {
    it('valida valor e moeda contra o Payment e ativa o plano; o id do provedor passa a ser a referência', async () => {
      db.add({});

      const result = await deliver(event());

      expect(result).toEqual({ received: true, duplicate: false });
      expect(ctx.prisma.subscription.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { userId: USER },
          update: expect.objectContaining({ planId: PLAN.id, status: 'ACTIVE' }),
        }),
      );
      expect(db.get()).toMatchObject({
        status: 'CONFIRMED',
        externalReference: SESSION,
        providerPaymentIntentId: INTENT,
      });
      expect(db.get()?.confirmedAt).toBeInstanceOf(Date);
      expect(ctx.getEvent('stripe', 'evt_1')).toMatchObject({ status: 'PROCESSED' });
      expect(db.audits.map((a) => a.action)).toContain('PAYMENT_CONFIRMED');
    });

    it('o evento é gravado como RECEIVED antes dos efeitos', async () => {
      db.add({});
      ctx.prisma.subscription.upsert.mockImplementation(async () => {
        expect(ctx.getEvent('stripe', 'evt_1')).toBeDefined();
      });
      await deliver(event());
      expect(ctx.prisma.webhookEvent.upsert).toHaveBeenCalled();
    });

    it('reentrega do mesmo evento: duplicate sem repetir o efeito', async () => {
      db.add({});
      await deliver(event());
      const again = await deliver(event());

      expect(again).toEqual({ received: true, duplicate: true });
      expect(ctx.prisma.subscription.upsert).toHaveBeenCalledTimes(1);
    });

    it('entregas simultâneas: só uma aplica o efeito', async () => {
      db.add({});
      const results = await Promise.all([deliver(event()), deliver(event())]);

      expect(results.filter((r) => r.duplicate)).toHaveLength(1);
      expect(ctx.prisma.subscription.upsert).toHaveBeenCalledTimes(1);
    });

    it('valor divergente: não ativa, Payment FAILED, auditoria PAYMENT_AMOUNT_MISMATCH e responde 200', async () => {
      db.add({});

      const result = await deliver(event({ amountInMinor: 1 }));

      expect(result).toEqual({ received: true, duplicate: false });
      expect(ctx.prisma.subscription.upsert).not.toHaveBeenCalled();
      expect(db.get()?.status).toBe('FAILED');
      expect(db.audits.map((a) => a.action)).toContain('PAYMENT_AMOUNT_MISMATCH');
    });

    it('moeda divergente (mesmo valor): mesmo tratamento', async () => {
      db.add({});

      await deliver(event({ currency: 'eur' }));

      expect(ctx.prisma.subscription.upsert).not.toHaveBeenCalled();
      expect(db.get()?.status).toBe('FAILED');
      expect(db.audits.map((a) => a.action)).toContain('PAYMENT_AMOUNT_MISMATCH');
    });

    it('moeda sem casas decimais: JPY 3000 grava e valida 3000 (sem dividir por 100)', async () => {
      db.add({ currency: 'jpy', amountInMinor: 3000, amount: 3000 });

      await deliver(event({ currency: 'jpy', amountInMinor: 3000 }));

      expect(db.get()?.status).toBe('CONFIRMED');
    });

    it('sem Payment local: PAYMENT_UNMATCHED_REFERENCE e nada é ativado', async () => {
      const result = await deliver(event());

      expect(result).toEqual({ received: true, duplicate: false });
      expect(ctx.prisma.subscription.upsert).not.toHaveBeenCalled();
      expect(db.audits.map((a) => a.action)).toEqual(['PAYMENT_UNMATCHED_REFERENCE']);
    });

    it('referência composta de outro usuário não sequestra o Payment', async () => {
      db.add({});

      await deliver(
        event({ paymentId: null, externalReference: `outro-user:${PLAN.id}:${PAYMENT_ID}` }),
      );

      expect(ctx.prisma.subscription.upsert).not.toHaveBeenCalled();
      expect(db.get()?.status).toBe('PENDING');
      expect(db.audits.map((a) => a.action)).toEqual(['PAYMENT_UNMATCHED_REFERENCE']);
    });

    it('referência composta de sessão antiga (sem planId gravado) continua ativando', async () => {
      db.add({ planId: null });

      await deliver(
        event({ paymentId: null, externalReference: `${USER}:${PLAN.id}:${PAYMENT_ID}` }),
      );

      expect(db.get()?.status).toBe('CONFIRMED');
    });

    it('Payment de outro provedor não é confirmado pela Stripe', async () => {
      db.add({ provider: 'mercadopago' });

      await deliver(event());

      expect(ctx.prisma.subscription.upsert).not.toHaveBeenCalled();
    });

    it('plano inexistente: não ativa e audita', async () => {
      db.add({});
      ctx.prisma.plan.findUnique.mockResolvedValue(null);

      await deliver(event());

      expect(ctx.prisma.subscription.upsert).not.toHaveBeenCalled();
      expect(db.audits.map((a) => a.action)).toEqual(['PAYMENT_UNMATCHED_REFERENCE']);
    });

    it('pagamento tardio: EXPIRED + confirmação válida vira CONFIRMED e ativa a assinatura', async () => {
      db.add({ status: 'EXPIRED' });

      await deliver(event());

      expect(db.get()?.status).toBe('CONFIRMED');
      expect(ctx.prisma.subscription.upsert).toHaveBeenCalledTimes(1);
    });

    it('nova tentativa de cartão: FAILED + confirmação válida vira CONFIRMED', async () => {
      db.add({ status: 'FAILED' });

      await deliver(event());

      expect(db.get()?.status).toBe('CONFIRMED');
    });

    it('async_payment_succeeded depois do completed: já confirmado, sem reativar', async () => {
      db.add({});
      await deliver(event());
      await deliver(
        event({ externalEventId: 'evt_2', eventType: 'checkout.session.async_payment_succeeded' }),
      );

      expect(ctx.prisma.subscription.upsert).toHaveBeenCalledTimes(1);
    });

    it('confirmação de Payment já REFUNDED não reativa o plano', async () => {
      db.add({ status: 'REFUNDED' });

      await deliver(event());

      expect(ctx.prisma.subscription.upsert).not.toHaveBeenCalled();
      expect(db.get()?.status).toBe('REFUNDED');
    });

    it('falha no meio: evento FAILED com a mensagem truncada (sem payload), erro sobe e a reentrega reprocessa', async () => {
      db.add({});
      ctx.prisma.subscription.upsert.mockRejectedValueOnce(new Error('x'.repeat(2000)));

      await expect(deliver(event())).rejects.toThrow();
      const failed = ctx.getEvent('stripe', 'evt_1');
      expect(failed?.status).toBe('FAILED');
      expect((failed?.lastError as string).length).toBeLessThanOrEqual(500);

      const retry = await deliver(event());
      expect(retry).toEqual({ received: true, duplicate: false });
      expect(ctx.getEvent('stripe', 'evt_1')).toMatchObject({ status: 'PROCESSED', attempts: 2 });
      expect(db.get()?.status).toBe('CONFIRMED');
    });
  });

  describe('eventos sem efeito de assinatura', () => {
    it.each([
      ['async_payment_failed', 'checkout.session.async_payment_failed'],
      ['payment_intent.payment_failed', 'payment_intent.payment_failed'],
    ])('%s: Payment PENDING vira FAILED sem ativar nem revogar', async (_n, eventType) => {
      db.add({});

      await deliver(event({ status: 'FAILED', eventType, amountInMinor: 0, currency: null }));

      expect(db.get()?.status).toBe('FAILED');
      expect(ctx.prisma.subscription.upsert).not.toHaveBeenCalled();
      expect(ctx.planAccess.revokePaidPlan).not.toHaveBeenCalled();
    });

    it('falha de pagamento não rebaixa um Payment já CONFIRMED', async () => {
      db.add({ status: 'CONFIRMED' });

      await deliver(event({ status: 'FAILED' }));

      expect(db.get()?.status).toBe('CONFIRMED');
    });

    it('checkout.session.expired: PENDING vira EXPIRED sem alterar assinatura', async () => {
      db.add({});

      await deliver(event({ status: 'EXPIRED', eventType: 'checkout.session.expired' }));

      expect(db.get()?.status).toBe('EXPIRED');
      expect(ctx.prisma.subscription.upsert).not.toHaveBeenCalled();
      expect(ctx.planAccess.revokePaidPlan).not.toHaveBeenCalled();
    });

    it('checkout.session.expired não derruba um Payment CONFIRMED', async () => {
      db.add({ status: 'CONFIRMED' });

      await deliver(event({ status: 'EXPIRED' }));

      expect(db.get()?.status).toBe('CONFIRMED');
    });

    it('IGNORED comum (pagamento assíncrono pendente) responde 200 sem gravar nada', async () => {
      const result = await deliver(
        event({ status: 'IGNORED', ignoredReason: 'async_payment_pending' }),
      );

      expect(result).toEqual({ received: true, duplicate: false });
      expect(ctx.eventCount()).toBe(0);
      expect(db.audits).toHaveLength(0);
    });
  });

  describe('estorno e disputa', () => {
    const confirmedPayment = () =>
      db.add({
        status: 'CONFIRMED',
        externalReference: SESSION,
        providerPaymentIntentId: INTENT,
        confirmedAt: new Date('2026-11-10T12:05:00Z'),
      });
    const reversed = (kind: 'refunded' | 'charged_back', id = 'evt_r') =>
      event({
        externalEventId: id,
        eventType: kind === 'refunded' ? 'charge.refunded' : 'charge.dispute.created',
        status: 'REVERSED',
        reversalKind: kind,
        paymentId: null,
        paymentExternalReference: id,
      });

    it('charge.refunded total: Payment REFUNDED, plano revogado e PAYMENT_REFUNDED (achado pelo payment_intent)', async () => {
      confirmedPayment();

      await deliver(reversed('refunded'));

      expect(db.get()?.status).toBe('REFUNDED');
      expect(ctx.planAccess.revokePaidPlan).toHaveBeenCalledWith(USER, expect.anything());
      expect(db.audits.map((a) => a.action)).toContain('PAYMENT_REFUNDED');
    });

    it('charge.dispute.created: revoga já na abertura com PAYMENT_CHARGED_BACK', async () => {
      confirmedPayment();

      await deliver(reversed('charged_back'));

      expect(db.get()?.status).toBe('REFUNDED');
      expect(ctx.planAccess.revokePaidPlan).toHaveBeenCalledTimes(1);
      expect(db.audits.map((a) => a.action)).toContain('PAYMENT_CHARGED_BACK');
    });

    it('disputa e estorno do mesmo pagamento: revoga e audita uma única vez', async () => {
      confirmedPayment();

      await deliver(reversed('charged_back', 'evt_d'));
      await deliver(reversed('refunded', 'evt_r'));

      expect(ctx.planAccess.revokePaidPlan).toHaveBeenCalledTimes(1);
      expect(
        db.audits.filter(
          (a) => a.action.startsWith('PAYMENT_') && a.action !== 'PAYMENT_UNMATCHED_REFERENCE',
        ),
      ).toHaveLength(1);
    });

    it('mesma regra do Mercado Pago: pagamento confirmado mais recente preserva o plano', async () => {
      confirmedPayment();
      db.add({
        id: '22222222-2222-4222-8222-222222222222',
        status: 'CONFIRMED',
        externalReference: 'cs_test_2',
        confirmedAt: new Date('2026-11-11T12:00:00Z'),
      });

      await deliver(reversed('refunded'));

      expect(db.get()?.status).toBe('REFUNDED');
      expect(ctx.planAccess.revokePaidPlan).not.toHaveBeenCalled();
    });

    it('assinatura já em outro plano: não revoga', async () => {
      confirmedPayment();
      ctx.prisma.subscription.findUnique.mockResolvedValue({ planId: 'plan-outro' });

      await deliver(reversed('refunded'));

      expect(ctx.planAccess.revokePaidPlan).not.toHaveBeenCalled();
    });

    it('fora de ordem: estorno antes da confirmação falha de forma controlada e fica FAILED para reentrega', async () => {
      db.add({ providerPaymentIntentId: INTENT });

      await expect(deliver(reversed('refunded'))).rejects.toThrow(ServiceUnavailableException);

      expect(ctx.getEvent('stripe', 'evt_r')).toMatchObject({ status: 'FAILED' });
      expect(db.get()?.status).toBe('PENDING');
      expect(ctx.planAccess.revokePaidPlan).not.toHaveBeenCalled();
    });

    it('o estorno que falhou por ordem é aplicado na reentrega, depois da confirmação', async () => {
      db.add({});
      // O charge.refunded casa por Payment.id (metadata do payment_intent) enquanto ainda PENDING.
      await expect(deliver({ ...reversed('refunded'), paymentId: PAYMENT_ID })).rejects.toThrow(
        ServiceUnavailableException,
      );

      await deliver(event());
      const retry = await deliver({ ...reversed('refunded'), paymentId: PAYMENT_ID });

      expect(retry).toEqual({ received: true, duplicate: false });
      expect(db.get()?.status).toBe('REFUNDED');
      expect(ctx.getEvent('stripe', 'evt_r')).toMatchObject({ status: 'PROCESSED', attempts: 2 });
    });

    it('charge sem Payment local (cobrança de outro produto): audita, não ativa nem revoga, sem reentrega infinita', async () => {
      const result = await deliver(reversed('refunded'));

      expect(result).toEqual({ received: true, duplicate: false });
      expect(db.audits.map((a) => a.action)).toEqual(['PAYMENT_UNMATCHED_REFERENCE']);
      expect(ctx.planAccess.revokePaidPlan).not.toHaveBeenCalled();
    });

    it('reembolso parcial: nada é revogado, fica AuditLog e o evento é gravado uma vez', async () => {
      confirmedPayment();
      const partial = event({
        externalEventId: 'evt_p',
        eventType: 'charge.refunded',
        status: 'IGNORED',
        ignoredReason: 'partial_refund',
        paymentId: null,
      });

      await deliver(partial);
      const again = await deliver(partial);

      expect(db.get()?.status).toBe('CONFIRMED');
      expect(ctx.planAccess.revokePaidPlan).not.toHaveBeenCalled();
      expect(db.audits.filter((a) => a.action === 'PAYMENT_PARTIAL_REFUND')).toHaveLength(1);
      expect(again.duplicate).toBe(true);
    });

    describe('disputa encerrada (charge.dispute.closed)', () => {
      const closed = (status: 'RESTORED' | 'IGNORED', id = 'evt_c') =>
        event({
          externalEventId: id,
          eventType: 'charge.dispute.closed',
          status,
          ...(status === 'IGNORED' && { ignoredReason: 'dispute_closed_lost' }),
          paymentId: null,
        });

      it('ganha: devolve o Payment a CONFIRMED, reativa o plano e audita PAYMENT_DISPUTE_WON', async () => {
        confirmedPayment();
        await deliver(reversed('charged_back'));
        ctx.prisma.subscription.upsert.mockClear();
        db.get()!.confirmedAt = new Date(); // período pago ainda vigente

        await deliver(closed('RESTORED'));

        expect(db.get()?.status).toBe('CONFIRMED');
        expect(ctx.prisma.subscription.upsert).toHaveBeenCalledWith(
          expect.objectContaining({
            where: { userId: USER },
            update: expect.objectContaining({ planId: PLAN.id, status: 'ACTIVE' }),
          }),
        );
        expect(db.audits.map((a) => a.action)).toContain('PAYMENT_DISPUTE_WON');
      });

      it('ganha, mas o período pago já acabou: Payment volta a CONFIRMED sem reativar o plano', async () => {
        confirmedPayment();
        db.get()!.confirmedAt = new Date('2026-01-01T00:00:00Z');
        await deliver(reversed('charged_back'));
        ctx.prisma.subscription.upsert.mockClear();

        await deliver(closed('RESTORED'));

        expect(db.get()?.status).toBe('CONFIRMED');
        expect(ctx.prisma.subscription.upsert).not.toHaveBeenCalled();
      });

      it('um reembolso de verdade nunca é restaurado por disputa ganha', async () => {
        confirmedPayment();
        await deliver(reversed('refunded'));

        await deliver(closed('RESTORED'));

        expect(db.get()?.status).toBe('REFUNDED');
      });

      it('com pagamento mais recente confirmado, restaura o histórico sem mexer na assinatura', async () => {
        confirmedPayment();
        await deliver(reversed('charged_back'));
        db.add({
          id: '22222222-2222-4222-8222-222222222222',
          status: 'CONFIRMED',
          externalReference: 'cs_test_2',
          confirmedAt: new Date('2099-01-01T00:00:00Z'),
        });
        ctx.prisma.subscription.upsert.mockClear();

        await deliver(closed('RESTORED'));

        expect(db.get()?.status).toBe('CONFIRMED');
        expect(ctx.prisma.subscription.upsert).not.toHaveBeenCalled();
      });

      it('perdida: continua revogado e fica PAYMENT_DISPUTE_LOST', async () => {
        confirmedPayment();
        await deliver(reversed('charged_back'));

        await deliver(closed('IGNORED'));

        expect(db.get()?.status).toBe('REFUNDED');
        expect(db.audits.map((a) => a.action)).toContain('PAYMENT_DISPUTE_LOST');
      });
    });
  });

  describe('reconciliação (sessão paga na Stripe, webhooks perdidos)', () => {
    const reconcile = (
      reconciled: NormalizedPaymentEvent | null,
      ref: { id: string; externalReference: string } = {
        id: PAYMENT_ID,
        externalReference: SESSION,
      },
    ) => {
      ctx.stripeProvider.retrieveCheckoutEvent.mockResolvedValue(reconciled);
      return ctx.service.reconcileStripePayment(ref);
    };
    const synthetic = (o: Partial<NormalizedPaymentEvent> = {}) =>
      event({ externalEventId: `reconcile:${SESSION}`, ...o });

    it('sessão paga: confirma pelo caminho do webhook e ativa o plano', async () => {
      db.add({ expiresAt: new Date('2026-11-10T12:30:00Z') });

      await expect(reconcile(synthetic())).resolves.toBe(true);

      expect(db.get()?.status).toBe('CONFIRMED');
      expect(ctx.prisma.subscription.upsert).toHaveBeenCalledTimes(1);
      expect(ctx.getEvent('stripe', `reconcile:${SESSION}`)).toMatchObject({ status: 'PROCESSED' });
    });

    it('reexecução e depois o webhook real tardio: sem segunda ativação', async () => {
      db.add({});
      await reconcile(synthetic());
      await reconcile(synthetic());
      await deliver(event());

      expect(ctx.prisma.subscription.upsert).toHaveBeenCalledTimes(1);
    });

    it('valor divergente na sessão: não ativa, FAILED e PAYMENT_AMOUNT_MISMATCH', async () => {
      db.add({});

      await reconcile(synthetic({ amountInMinor: 1 }));

      expect(ctx.prisma.subscription.upsert).not.toHaveBeenCalled();
      expect(db.get()?.status).toBe('FAILED');
      expect(db.audits.map((a) => a.action)).toContain('PAYMENT_AMOUNT_MISMATCH');
    });

    it('sessão ainda não paga: devolve false e não toca o Payment', async () => {
      db.add({});

      await expect(reconcile(null)).resolves.toBe(false);

      expect(db.get()?.status).toBe('PENDING');
      expect(ctx.prisma.subscription.upsert).not.toHaveBeenCalled();
    });

    it('sessão que aponta para outro Payment: ignorada', async () => {
      db.add({});

      await expect(
        reconcile(synthetic({ paymentId: '99999999-9999-4999-8999-999999999999' })),
      ).resolves.toBe(false);

      expect(ctx.prisma.subscription.upsert).not.toHaveBeenCalled();
    });

    it('erro da Stripe propaga (quem chama deixa PENDING)', async () => {
      db.add({});
      ctx.stripeProvider.retrieveCheckoutEvent.mockRejectedValue(new Error('stripe down'));

      await expect(
        ctx.service.reconcileStripePayment({ id: PAYMENT_ID, externalReference: SESSION }),
      ).rejects.toThrow('stripe down');
      expect(db.get()?.status).toBe('PENDING');
    });
  });
});
