import {
  buildWebhookService,
  MP_PAYMENT_ID,
  PAYMENT_ID,
  paymentEvent,
  PLAN,
} from './payments.webhook-test-utils';
import { PaymentEvent } from '../domain/payment.ports';

// Fluxo do webhook de ponta a ponta no service (provedor dublê, banco em memória): idempotência, valor e moeda
// contra o Payment gravado, expiração, estorno, disputa, cobrança em dobro e eventos fora de ordem.

type Ctx = Awaited<ReturnType<typeof buildWebhookService>>;

const USER = 'user-1';
const OTHER_ID = '22222222-2222-4222-8222-222222222222';

const failed = (status = 'rejected') =>
  paymentEvent({ eventId: `${MP_PAYMENT_ID}:${status}:x`, status: 'FAILED' });
const reversed = (kind: 'refunded' | 'charged_back', overrides: Partial<PaymentEvent> = {}) =>
  paymentEvent({
    eventId: `${MP_PAYMENT_ID}:${kind}:x`,
    status: 'REVERSED',
    reversalKind: kind,
    ...overrides,
  });
const restored = () =>
  paymentEvent({ eventId: `${MP_PAYMENT_ID}:charged_back:reimbursed`, status: 'RESTORED' });

describe('PaymentsService webhook de pagamento', () => {
  let ctx: Ctx;

  beforeEach(async () => {
    ctx = await buildWebhookService();
    ctx.prisma.plan.findUnique.mockResolvedValue(PLAN);
    ctx.prisma.subscription.findUnique.mockResolvedValue({ planId: PLAN.id, expiresAt: null });
    ctx.config.PAYMENT_ALERT_EMAIL = 'dono@example.com';
  });

  const alerts = () => ctx.mailService.sendPaymentAlertEmail.mock.calls.map(([a]) => a.kind);
  const activations = () => ctx.prisma.subscription.upsert.mock.calls.length;
  const confirmed = (overrides: Record<string, unknown> = {}) =>
    ctx.seedCheckout({
      status: 'CONFIRMED',
      externalReference: MP_PAYMENT_ID,
      providerPaymentIntentId: MP_PAYMENT_ID,
      confirmedAt: new Date('2026-11-10T12:05:00Z'),
      ...overrides,
    });

  describe('mesmo usuário, eventos ao mesmo tempo', () => {
    // Assinatura com estado, para a segunda transação enxergar o que a primeira gravou.
    const statefulSubscription = () => {
      let row: { planId: string; expiresAt: Date | null } | null = null;
      ctx.prisma.subscription.findUnique.mockImplementation(async () => row);
      ctx.prisma.subscription.upsert.mockImplementation(async ({ create }) => {
        row = { planId: create.planId, expiresAt: create.expiresAt };
      });
      return () => row;
    };

    it('duas aprovações dão dois períodos, não um', async () => {
      const subscription = statefulSubscription();
      ctx.seedCheckout();
      ctx.seedCheckout({ id: OTHER_ID });

      await Promise.all([
        ctx.service.reconcilePayment(PAYMENT_ID),
        ctx.service.reconcilePayment(OTHER_ID),
      ]);

      const days = (subscription()!.expiresAt!.getTime() - Date.now()) / 864e5;
      expect(Math.round(days)).toBe(60);
    });

    it('estorno também trava o usuário, depois do pagamento', async () => {
      confirmed();

      await ctx.deliver(reversed('refunded'));

      expect(ctx.lockKeys).toEqual([`payment:${PAYMENT_ID}`, `user:${USER}`]);
    });

    beforeEach(() => {
      ctx.provider.findApprovedPayment.mockImplementation(async (paymentId: string) => {
        const mpId = paymentId === PAYMENT_ID ? MP_PAYMENT_ID : '2002';
        return paymentEvent({
          eventId: `${mpId}:approved:accredited`,
          providerPaymentId: mpId,
          paymentId,
        });
      });
    });
  });

  describe('confirmação', () => {
    it('valida valor e moeda, ativa o plano e guarda o id do provedor', async () => {
      ctx.seedCheckout();

      await expect(ctx.deliver()).resolves.toEqual({ received: true, duplicate: false });

      expect(ctx.prisma.subscription.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { userId: USER },
          update: expect.objectContaining({ planId: PLAN.id, status: 'ACTIVE' }),
        }),
      );
      expect(ctx.getPayment()).toMatchObject({
        status: 'CONFIRMED',
        externalReference: MP_PAYMENT_ID,
        providerPaymentIntentId: MP_PAYMENT_ID,
      });
      expect(ctx.getEvent(`${MP_PAYMENT_ID}:approved:accredited`)).toMatchObject({
        status: 'PROCESSED',
      });
      expect(ctx.auditActions()).toContain('PAYMENT_CONFIRMED');
      expect(ctx.mailService.sendPaymentApprovedEmail).toHaveBeenCalledTimes(1);
    });

    it('reentrega: duplicate, sem repetir efeito nem e-mail', async () => {
      ctx.seedCheckout();
      await ctx.deliver();

      await expect(ctx.deliver()).resolves.toEqual({ received: true, duplicate: true });

      expect(activations()).toBe(1);
      expect(ctx.mailService.sendPaymentApprovedEmail).toHaveBeenCalledTimes(1);
    });

    it('entregas simultâneas: só uma aplica o efeito', async () => {
      ctx.seedCheckout();

      const results = await Promise.all([ctx.deliver(), ctx.deliver()]);

      expect(results.filter((r) => r.duplicate)).toHaveLength(1);
      expect(activations()).toBe(1);
    });

    it.each([
      ['valor', { amountInMinor: 1 }],
      ['moeda', { currency: 'usd' }],
    ])('%s divergente: não ativa, FAILED, auditoria e alerta ao dono', async (_n, overrides) => {
      ctx.seedCheckout();

      await ctx.deliver(paymentEvent(overrides));

      expect(activations()).toBe(0);
      expect(ctx.getPayment()?.status).toBe('FAILED');
      expect(ctx.auditActions()).toContain('PAYMENT_AMOUNT_MISMATCH');
      expect(alerts()).toEqual(['amount_mismatch']);
    });

    it('sem Payment local: audita, alerta e não ativa', async () => {
      await ctx.deliver();

      expect(activations()).toBe(0);
      expect(ctx.auditActions()).toEqual(['PAYMENT_UNMATCHED_REFERENCE']);
      expect(alerts()).toEqual(['unmatched']);
    });

    it('sem PAYMENT_ALERT_EMAIL não envia e-mail de alerta', async () => {
      delete ctx.config.PAYMENT_ALERT_EMAIL;

      await ctx.deliver();

      expect(ctx.mailService.sendPaymentAlertEmail).not.toHaveBeenCalled();
    });

    it('Payment de outro provedor (linha antiga) não é confirmado', async () => {
      ctx.seedCheckout({ provider: 'stripe' });

      await ctx.deliver();

      expect(activations()).toBe(0);
    });

    it.each(['EXPIRED', 'FAILED'])(
      '%s + aprovado válido (Pix atrasado, nova tentativa) vira CONFIRMED',
      async (status) => {
        ctx.seedCheckout({ status });

        await ctx.deliver();

        expect(ctx.getPayment()?.status).toBe('CONFIRMED');
        expect(activations()).toBe(1);
      },
    );

    it('segundo pagamento aprovado no mesmo checkout: cobrança em dobro, alerta e sem segunda ativação', async () => {
      ctx.seedCheckout();
      await ctx.deliver();

      await ctx.deliver(paymentEvent({ eventId: '1002:approved:x', providerPaymentId: '1002' }));

      expect(activations()).toBe(1);
      expect(ctx.auditActions()).toContain('PAYMENT_DUPLICATE_CHARGE');
      expect(alerts()).toEqual(['duplicate_charge']);
    });

    it('reembolso da cobrança em dobro não revoga o plano', async () => {
      confirmed();

      await ctx.deliver(
        reversed('refunded', { eventId: '1002:refunded:x', providerPaymentId: '1002' }),
      );

      expect(ctx.getPayment()?.status).toBe('CONFIRMED');
      expect(ctx.planAccess.revokePaidPlan).not.toHaveBeenCalled();
    });

    it('falha no meio: evento FAILED com mensagem truncada, erro sobe e a reentrega reprocessa', async () => {
      ctx.seedCheckout();
      ctx.prisma.subscription.upsert.mockRejectedValueOnce(new Error('x'.repeat(2000)));
      const key = `${MP_PAYMENT_ID}:approved:accredited`;

      await expect(ctx.deliver()).rejects.toThrow();
      expect(ctx.getEvent(key)?.status).toBe('FAILED');
      expect((ctx.getEvent(key)?.lastError as string).length).toBeLessThanOrEqual(500);

      await expect(ctx.deliver()).resolves.toEqual({ received: true, duplicate: false });
      expect(ctx.getEvent(key)).toMatchObject({ status: 'PROCESSED', attempts: 2 });
      expect(ctx.getPayment()?.status).toBe('CONFIRMED');
    });
  });

  describe('sem efeito de assinatura', () => {
    it.each(['rejected', 'cancelled'])(
      '%s: PENDING vira FAILED e o comprador é avisado',
      async (status) => {
        ctx.seedCheckout();

        await ctx.deliver(failed(status));

        expect(ctx.getPayment()?.status).toBe('FAILED');
        expect(activations()).toBe(0);
        expect(ctx.mailService.sendPaymentFailedEmail).toHaveBeenCalledWith(
          expect.objectContaining({ status, providerPaymentId: MP_PAYMENT_ID }),
        );
      },
    );

    it('falha não rebaixa um Payment já CONFIRMED', async () => {
      confirmed();

      await ctx.deliver(failed());

      expect(ctx.getPayment()?.status).toBe('CONFIRMED');
      expect(ctx.mailService.sendPaymentFailedEmail).not.toHaveBeenCalled();
    });

    it('PENDING (Pix/boleto em aberto) e tópico ignorado: 200 sem gravar nada', async () => {
      ctx.seedCheckout();

      await ctx.deliver(paymentEvent({ status: 'PENDING' }));
      await ctx.deliver(null);

      expect(ctx.eventCount()).toBe(0);
      expect(ctx.getPayment()?.status).toBe('PENDING');
    });
  });

  describe('estorno e contestação', () => {
    it('reembolso total: REFUNDED, plano revogado e auditoria', async () => {
      confirmed();

      await ctx.deliver(reversed('refunded'));

      expect(ctx.getPayment()?.status).toBe('REFUNDED');
      expect(ctx.planAccess.revokePaidPlan).toHaveBeenCalledWith(USER, expect.anything());
      expect(ctx.auditActions()).toContain('PAYMENT_REFUNDED');
    });

    it('chargeback: revoga na abertura e alerta o dono', async () => {
      confirmed();

      await ctx.deliver(reversed('charged_back'));

      expect(ctx.getPayment()?.status).toBe('REFUNDED');
      expect(ctx.auditActions()).toContain('PAYMENT_CHARGED_BACK');
      expect(alerts()).toEqual(['chargeback']);
    });

    it('pagamento confirmado mais recente preserva o plano', async () => {
      confirmed();
      confirmed({
        id: OTHER_ID,
        externalReference: '2002',
        providerPaymentIntentId: '2002',
        confirmedAt: new Date('2026-11-11T12:00:00Z'),
      });

      await ctx.deliver(reversed('refunded'));

      expect(ctx.getPayment()?.status).toBe('REFUNDED');
      expect(ctx.planAccess.revokePaidPlan).not.toHaveBeenCalled();
    });

    it('assinatura já em outro plano: não revoga', async () => {
      confirmed();
      ctx.prisma.subscription.findUnique.mockResolvedValue({ planId: 'plan-outro' });

      await ctx.deliver(reversed('refunded'));

      expect(ctx.planAccess.revokePaidPlan).not.toHaveBeenCalled();
    });

    it('estorno processado antes do aprovado: o aprovado atrasado não ativa', async () => {
      ctx.seedCheckout();

      await ctx.deliver(reversed('refunded'));
      await ctx.deliver();

      expect(activations()).toBe(0);
      expect(ctx.planAccess.revokePaidPlan).not.toHaveBeenCalled();
      expect(ctx.auditActions()).toContain('PAYMENT_APPROVED_AFTER_REVERSAL');
    });

    it('reembolso parcial: não revoga, fica AuditLog', async () => {
      confirmed();

      await ctx.deliver(
        paymentEvent({ eventId: '1001:approved:partially_refunded', partiallyRefunded: true }),
      );

      expect(ctx.getPayment()?.status).toBe('CONFIRMED');
      expect(ctx.planAccess.revokePaidPlan).not.toHaveBeenCalled();
      expect(ctx.auditActions()).toContain('PAYMENT_PARTIAL_REFUND');
    });

    it('contestação ganha: volta a CONFIRMED e reativa o plano ainda vigente', async () => {
      confirmed({ confirmedAt: new Date() });
      await ctx.deliver(reversed('charged_back'));
      ctx.prisma.subscription.upsert.mockClear();

      await ctx.deliver(restored());

      expect(ctx.getPayment()?.status).toBe('CONFIRMED');
      expect(activations()).toBe(1);
      expect(ctx.auditActions()).toContain('PAYMENT_DISPUTE_WON');
    });

    it('contestação ganha de renovação empilhada: volta até o periodEnd, não confirmação + 1 ciclo', async () => {
      const day = 864e5;
      // Renovada 40 dias atrás em cima do período anterior: confirmação + 30 já passou, o período pago não.
      const periodStart = new Date(Date.now() - 10 * day);
      const periodEnd = new Date(Date.now() + 20 * day);
      confirmed({ confirmedAt: new Date(Date.now() - 40 * day), periodStart, periodEnd });
      await ctx.deliver(reversed('charged_back'));
      ctx.prisma.subscription.upsert.mockClear();

      await ctx.deliver(restored());

      expect(ctx.prisma.subscription.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          update: expect.objectContaining({
            expiresAt: periodEnd,
            currentPeriodStart: periodStart,
            currentPeriodEnd: periodEnd,
          }),
        }),
      );
    });

    it('um reembolso de verdade nunca é restaurado', async () => {
      confirmed();
      await ctx.deliver(reversed('refunded'));

      await ctx.deliver(restored());

      expect(ctx.getPayment()?.status).toBe('REFUNDED');
    });

    it('contestação perdida: continua revogado e fica PAYMENT_DISPUTE_LOST', async () => {
      confirmed();
      await ctx.deliver(reversed('charged_back'));

      await ctx.deliver(
        reversed('charged_back', { eventId: '1001:charged_back:settled', disputeLost: true }),
      );

      expect(ctx.getPayment()?.status).toBe('REFUNDED');
      expect(ctx.auditActions()).toContain('PAYMENT_DISPUTE_LOST');
    });
  });

  describe('reconciliação (webhook perdido)', () => {
    const reconcile = (event: PaymentEvent | null) => {
      ctx.provider.findApprovedPayment.mockResolvedValue(event);
      return ctx.service.reconcilePayment(paymentEvent().paymentId!);
    };

    it('aprovado: confirma pelo caminho do webhook; o webhook tardio não reativa', async () => {
      ctx.seedCheckout();

      await expect(reconcile(paymentEvent())).resolves.toBe(true);
      await ctx.deliver();

      expect(ctx.getPayment()?.status).toBe('CONFIRMED');
      expect(activations()).toBe(1);
    });

    it.each([
      ['sem pagamento aprovado', null],
      ['pagamento de outro checkout', paymentEvent({ paymentId: OTHER_ID })],
    ])('%s: false e nada muda', async (_n, event) => {
      ctx.seedCheckout();

      await expect(reconcile(event)).resolves.toBe(false);

      expect(ctx.getPayment()?.status).toBe('PENDING');
    });
  });
});
