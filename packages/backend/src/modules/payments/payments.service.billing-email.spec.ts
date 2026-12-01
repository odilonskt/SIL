import { buildWebhookService, PLAN } from './payments.webhook-test-utils';

/**
 * Cenários de #313 ("webhook confirmado processado uma vez -> 1 recibo", "mudança de plano distinta de 1a
 * assinatura/renovação", "valores/plano/data sempre do servidor"). Ver openspec/changes/add-billing-transactional-
 * emails/specs/billing-emails/spec.md. Usa o Prisma em memória do webhook: o e-mail só sai depois do commit da
 * transação e nunca na reentrega.
 */
describe('PaymentsService — e-mails de cobrança', () => {
  let ctx: Awaited<ReturnType<typeof buildWebhookService>>;

  const planNamed = (id: string, name: string) => ({ ...PLAN, id, name });

  // O `Payment` nasce no checkout e o evento só aponta para ele (nada do payload é confiado).
  const stripeEvent = (overrides: Record<string, unknown> = {}) => ({
    externalEventId: 'evt_1',
    eventType: 'checkout.session.completed',
    status: 'CONFIRMED',
    paymentId: 'pay-s1',
    externalReference: null,
    paymentExternalReference: 'cs_test_1',
    providerPaymentIntentId: 'pi_1',
    currency: 'brl',
    amountInMinor: 9990,
    ...overrides,
  });
  const seedStripeCheckout = (overrides: Record<string, unknown> = {}) => {
    ctx.prisma.payment.findUnique.mockResolvedValue({
      id: 'pay-s1',
      userId: 'user-1',
      provider: 'stripe',
      kind: 'PLAN',
      planId: 'plan-1',
      status: 'PENDING',
      amountInMinor: 9990,
      currency: 'brl',
      externalReference: 'pending:pay-s1',
      ...overrides,
    });
    ctx.prisma.payment.updateMany.mockResolvedValue({ count: 1 });
  };
  const deliver = () => ctx.service.handleStripeWebhook(Buffer.from('{}'), 'sig');

  beforeEach(async () => {
    ctx = await buildWebhookService();
    ctx.prisma.plan.findUnique.mockResolvedValue(planNamed('plan-1', 'Pro'));
    ctx.prisma.subscription.findUnique.mockResolvedValue(null);
    ctx.stripeProvider.parseWebhookEvent.mockResolvedValue(stripeEvent());
    seedStripeCheckout();
  });

  describe('billing.payment-approved', () => {
    it('evento CONFIRMED chama sendPaymentApprovedEmail com valor/moeda/plano do servidor', async () => {
      ctx.prisma.plan.findUnique.mockResolvedValue({
        ...planNamed('plan-1', 'Pro'),
        billingCycle: 'YEARLY',
      });

      await deliver();

      expect(ctx.mailService.sendPaymentApprovedEmail).toHaveBeenCalledTimes(1);
      expect(ctx.mailService.sendPaymentApprovedEmail).toHaveBeenCalledWith(
        expect.objectContaining({
          to: 'user@example.com',
          userId: 'user-1',
          paymentId: 'pay-s1',
          amount: 99.9,
          currency: 'brl',
          planName: 'Pro',
          billingCycle: 'YEARLY',
          provider: 'stripe',
        }),
      );
      expect(ctx.mailService.sendPlanChangedEmail).not.toHaveBeenCalled();
    });

    it('reentrega do mesmo webhook (evento já PROCESSED) não envia de novo', async () => {
      await deliver();
      await deliver();

      expect(ctx.mailService.sendPaymentApprovedEmail).toHaveBeenCalledTimes(1);
    });

    it('Payment já CONFIRMED (outro evento do mesmo pagamento) não reenvia o recibo', async () => {
      seedStripeCheckout({ status: 'CONFIRMED' });

      await deliver();

      expect(ctx.mailService.sendPaymentApprovedEmail).not.toHaveBeenCalled();
    });

    it('valor divergente do gravado no checkout (não ativa) também não envia recibo', async () => {
      ctx.stripeProvider.parseWebhookEvent.mockResolvedValue(stripeEvent({ amountInMinor: 1 }));

      await deliver();

      expect(ctx.mailService.sendPaymentApprovedEmail).not.toHaveBeenCalled();
    });

    it('transação desfeita (erro no meio) não envia e-mail', async () => {
      ctx.prisma.subscription.upsert.mockRejectedValueOnce(new Error('db caiu'));

      await expect(deliver()).rejects.toThrow('db caiu');

      expect(ctx.mailService.sendPaymentApprovedEmail).not.toHaveBeenCalled();
    });

    it('falha ao montar/enviar o e-mail não derruba o webhook já processado', async () => {
      ctx.prisma.user.findUnique.mockRejectedValueOnce(new Error('db lento'));

      const result = await deliver();

      expect(result).toEqual({ received: true, duplicate: false });
      expect(ctx.getEvent('stripe', 'evt_1')).toMatchObject({ status: 'PROCESSED' });
    });
  });

  describe('billing.plan-changed', () => {
    it('upgrade (planId anterior != novo) chama sendPlanChangedEmail com os dois nomes de plano', async () => {
      seedStripeCheckout({ planId: 'plan-b' });
      ctx.prisma.subscription.findUnique.mockResolvedValue({ planId: 'plan-a' });
      ctx.prisma.plan.findUnique.mockImplementation(
        ({ where: { id } }: { where: { id: string } }) =>
          Promise.resolve(
            id === 'plan-b' ? planNamed('plan-b', 'Premium') : planNamed('plan-a', 'Básico'),
          ),
      );

      await deliver();

      expect(ctx.mailService.sendPlanChangedEmail).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: 'user-1',
          paymentId: 'pay-s1',
          oldPlanId: 'plan-a',
          oldPlanName: 'Básico',
          newPlanId: 'plan-b',
          newPlanName: 'Premium',
        }),
      );
      expect(ctx.mailService.sendPaymentApprovedEmail).not.toHaveBeenCalled();
    });

    it('primeira assinatura (sem Subscription prévia) NÃO dispara plan-changed, só payment-approved', async () => {
      seedStripeCheckout({ planId: 'plan-b' });
      ctx.prisma.plan.findUnique.mockResolvedValue(planNamed('plan-b', 'Premium'));

      await deliver();

      expect(ctx.mailService.sendPlanChangedEmail).not.toHaveBeenCalled();
      expect(ctx.mailService.sendPaymentApprovedEmail).toHaveBeenCalled();
    });

    it('renovação do mesmo plano (planId igual) NÃO dispara plan-changed, só payment-approved', async () => {
      seedStripeCheckout({ planId: 'plan-a' });
      ctx.prisma.subscription.findUnique.mockResolvedValue({ planId: 'plan-a' });
      ctx.prisma.plan.findUnique.mockResolvedValue(planNamed('plan-a', 'Básico'));

      await deliver();

      expect(ctx.mailService.sendPlanChangedEmail).not.toHaveBeenCalled();
      expect(ctx.mailService.sendPaymentApprovedEmail).toHaveBeenCalled();
    });
  });

  describe('eventos sem confirmação', () => {
    it.each([
      ['IGNORED', { status: 'IGNORED', amountInMinor: 0, currency: null }],
      ['FAILED', { status: 'FAILED', eventType: 'payment_intent.payment_failed' }],
    ])('evento %s não dispara payment-approved nem plan-changed', async (_nome, overrides) => {
      ctx.stripeProvider.parseWebhookEvent.mockResolvedValue(stripeEvent(overrides));

      await deliver();

      expect(ctx.mailService.sendPaymentApprovedEmail).not.toHaveBeenCalled();
      expect(ctx.mailService.sendPlanChangedEmail).not.toHaveBeenCalled();
    });
  });
});
