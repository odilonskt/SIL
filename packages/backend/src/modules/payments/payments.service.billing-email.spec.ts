import { buildWebhookService, mpPayment, PLAN } from './payments.webhook-test-utils';

/**
 * Cenários de #313 ("webhook approved processado uma vez -> 1 recibo", "pagamento recusado
 * avisa sem dado de cartão", "mudança de plano distinta de 1a assinatura/renovação",
 * "valores/plano/data sempre do servidor"). Ver openspec/changes/add-billing-transactional-
 * emails/specs/billing-emails/spec.md. Usa o Prisma em memória do webhook de integridade: o
 * e-mail só sai depois do commit da transação e nunca na reentrega.
 */
describe('PaymentsService — e-mails de cobrança', () => {
  let ctx: Awaited<ReturnType<typeof buildWebhookService>>;

  const planNamed = (id: string, name: string) => ({ ...PLAN, id, name });

  // Fluxo Stripe atual: o `Payment` nasce no checkout e o evento só aponta para ele (nada do payload é confiado).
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
  const seedStripeCheckout = () => {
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
    });
    ctx.prisma.payment.updateMany.mockResolvedValue({ count: 1 });
  };

  beforeEach(async () => {
    ctx = await buildWebhookService();
    ctx.prisma.plan.findUnique.mockResolvedValue(planNamed('plan-1', 'Pro'));
    ctx.prisma.subscription.findUnique.mockResolvedValue(null);
    // O Mercado Pago só ativa com o Payment PENDING do checkout (3º segmento do external_reference).
    ctx.seedCheckout();
  });

  describe('billing.payment-approved', () => {
    it('Mercado Pago: pagamento aprovado chama sendPaymentApprovedEmail com valor/plano/data do servidor', async () => {
      ctx.setProviderPayment(mpPayment());

      await ctx.deliver('999');

      expect(ctx.mailService.sendPaymentApprovedEmail).toHaveBeenCalledTimes(1);
      expect(ctx.mailService.sendPaymentApprovedEmail).toHaveBeenCalledWith(
        expect.objectContaining({
          to: 'user@example.com',
          userId: 'user-1',
          paymentId: ctx.getPayment('999')?.id,
          amount: 99,
          planName: 'Pro',
          billingCycle: 'MONTHLY',
          provider: 'mercadopago',
        }),
      );
      expect(ctx.mailService.sendPlanChangedEmail).not.toHaveBeenCalled();
    });

    it('Stripe: evento CONFIRMED chama sendPaymentApprovedEmail com valor/moeda/plano do servidor', async () => {
      ctx.stripeProvider.parseWebhookEvent.mockResolvedValue(stripeEvent());
      seedStripeCheckout();
      ctx.prisma.plan.findUnique.mockResolvedValue({
        ...planNamed('plan-1', 'Pro'),
        billingCycle: 'YEARLY',
      });

      await ctx.service.handleStripeWebhook(Buffer.from('{}'), 'sig');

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
    });

    it('reentrega do mesmo webhook (evento já PROCESSED) não envia de novo', async () => {
      ctx.setProviderPayment(mpPayment());

      await ctx.deliver('999');
      await ctx.deliver('999');

      expect(ctx.mailService.sendPaymentApprovedEmail).toHaveBeenCalledTimes(1);
    });

    it('Payment já CONFIRMED (reentrega sem evento) não reenvia o recibo', async () => {
      ctx.seedPayment('999', { userId: 'user-1', status: 'CONFIRMED' });
      ctx.setProviderPayment(mpPayment());

      await ctx.deliver('999');

      expect(ctx.mailService.sendPaymentApprovedEmail).not.toHaveBeenCalled();
    });

    it('valor divergente do plano (não ativa) também não envia recibo', async () => {
      ctx.setProviderPayment(mpPayment({ transaction_amount: 1 }));

      await ctx.deliver('999');

      expect(ctx.mailService.sendPaymentApprovedEmail).not.toHaveBeenCalled();
    });

    it('transação desfeita (erro no meio) não envia e-mail', async () => {
      ctx.setProviderPayment(mpPayment());
      ctx.prisma.subscription.upsert.mockRejectedValueOnce(new Error('db caiu'));

      await expect(ctx.deliver('999')).rejects.toThrow('db caiu');

      expect(ctx.mailService.sendPaymentApprovedEmail).not.toHaveBeenCalled();
    });

    it('falha ao montar/enviar o e-mail não derruba o webhook já processado', async () => {
      ctx.setProviderPayment(mpPayment());
      ctx.prisma.user.findUnique.mockRejectedValueOnce(new Error('db lento'));

      const result = await ctx.deliver('999');

      expect(result).toEqual({ received: true, duplicate: false });
      expect(ctx.getEvent('mercadopago', '999:approved')).toMatchObject({ status: 'PROCESSED' });
    });
  });

  describe('billing.plan-changed', () => {
    it('upgrade (planId anterior != novo) chama sendPlanChangedEmail com os dois nomes de plano', async () => {
      ctx.seedCheckout({ planId: 'plan-b' });
      ctx.setProviderPayment(mpPayment({ external_reference: 'user-1:plan-b:chk-1' }));
      ctx.prisma.subscription.findUnique.mockResolvedValue({ planId: 'plan-a' });
      ctx.prisma.plan.findUnique.mockImplementation(
        ({ where: { id } }: { where: { id: string } }) =>
          Promise.resolve(
            id === 'plan-b' ? planNamed('plan-b', 'Premium') : planNamed('plan-a', 'Básico'),
          ),
      );

      await ctx.deliver('999');

      expect(ctx.mailService.sendPlanChangedEmail).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: 'user-1',
          paymentId: ctx.getPayment('999')?.id,
          oldPlanId: 'plan-a',
          oldPlanName: 'Básico',
          newPlanId: 'plan-b',
          newPlanName: 'Premium',
        }),
      );
      expect(ctx.mailService.sendPaymentApprovedEmail).not.toHaveBeenCalled();
    });

    it('primeira assinatura (sem Subscription prévia) NÃO dispara plan-changed, só payment-approved', async () => {
      ctx.seedCheckout({ planId: 'plan-b' });
      ctx.setProviderPayment(mpPayment({ external_reference: 'user-1:plan-b:chk-1' }));
      ctx.prisma.plan.findUnique.mockResolvedValue(planNamed('plan-b', 'Premium'));

      await ctx.deliver('999');

      expect(ctx.mailService.sendPlanChangedEmail).not.toHaveBeenCalled();
      expect(ctx.mailService.sendPaymentApprovedEmail).toHaveBeenCalled();
    });

    it('renovação do mesmo plano (planId igual) NÃO dispara plan-changed, só payment-approved', async () => {
      ctx.seedCheckout({ planId: 'plan-a' });
      ctx.setProviderPayment(mpPayment({ external_reference: 'user-1:plan-a:chk-1' }));
      ctx.prisma.subscription.findUnique.mockResolvedValue({ planId: 'plan-a' });
      ctx.prisma.plan.findUnique.mockResolvedValue(planNamed('plan-a', 'Básico'));

      await ctx.deliver('999');

      expect(ctx.mailService.sendPlanChangedEmail).not.toHaveBeenCalled();
      expect(ctx.mailService.sendPaymentApprovedEmail).toHaveBeenCalled();
    });
  });

  describe('billing.payment-failed (só Mercado Pago)', () => {
    it('status "rejected" chama sendPaymentFailedEmail sem nenhum campo de cartão', async () => {
      ctx.setProviderPayment(mpPayment({ status: 'rejected' }));

      await ctx.deliver('999');

      expect(ctx.mailService.sendPaymentFailedEmail).toHaveBeenCalledWith({
        to: 'user@example.com',
        userId: 'user-1',
        mercadoPagoPaymentId: '999',
        status: 'rejected',
      });
      const arg = ctx.mailService.sendPaymentFailedEmail.mock.calls[0][0];
      for (const forbidden of ['card', 'cardNumber', 'cvv', 'bin', 'lastFourDigits']) {
        expect(arg).not.toHaveProperty(forbidden);
      }
      expect(ctx.prisma.subscription.upsert).not.toHaveBeenCalled();
      expect(ctx.eventCount()).toBe(0);
    });

    it('status "cancelled" chama o mesmo método com status "cancelled"', async () => {
      ctx.setProviderPayment(mpPayment({ status: 'cancelled' }));

      await ctx.deliver('999');

      expect(ctx.mailService.sendPaymentFailedEmail).toHaveBeenCalledWith(
        expect.objectContaining({ status: 'cancelled', mercadoPagoPaymentId: '999' }),
      );
    });

    it('falha ao consultar o usuário não derruba o webhook (200)', async () => {
      ctx.setProviderPayment(mpPayment({ status: 'rejected' }));
      ctx.prisma.user.findUnique.mockRejectedValueOnce(new Error('db lento'));

      await expect(ctx.deliver('999')).resolves.toEqual({ received: true, duplicate: false });
    });

    it('Stripe IGNORED (checkout sem status de falha distinguível) NÃO chama sendPaymentFailedEmail', async () => {
      ctx.stripeProvider.parseWebhookEvent.mockResolvedValue(
        stripeEvent({ status: 'IGNORED', amountInMinor: 0, currency: null }),
      );

      await ctx.service.handleStripeWebhook(Buffer.from('{}'), 'sig');

      expect(ctx.mailService.sendPaymentFailedEmail).not.toHaveBeenCalled();
    });

    it('pending não dispara nem payment-approved nem payment-failed', async () => {
      ctx.setProviderPayment(mpPayment({ status: 'pending' }));

      await ctx.deliver('999');

      expect(ctx.mailService.sendPaymentApprovedEmail).not.toHaveBeenCalled();
      expect(ctx.mailService.sendPaymentFailedEmail).not.toHaveBeenCalled();
    });
  });
});
