import {
  buildWebhookService,
  MP_PAYMENT_ID,
  PAYMENT_ID,
  paymentEvent,
  PLAN,
} from './payments.webhook-test-utils';

/**
 * Cenários de #313 ("webhook confirmado processado uma vez -> 1 recibo", "mudança de plano distinta de 1a
 * assinatura/renovação", "valores/plano/data sempre do servidor"). Ver openspec/changes/add-billing-transactional-
 * emails/specs/billing-emails/spec.md. Usa o Prisma em memória do webhook: o e-mail só sai depois do commit da
 * transação e nunca na reentrega.
 */
describe('PaymentsService — e-mails de cobrança', () => {
  let ctx: Awaited<ReturnType<typeof buildWebhookService>>;

  const planNamed = (id: string, name: string) => ({ ...PLAN, id, name });

  const deliver = () => ctx.deliver();

  beforeEach(async () => {
    ctx = await buildWebhookService();
    ctx.prisma.plan.findUnique.mockResolvedValue(planNamed('plan-1', 'Pro'));
    ctx.prisma.subscription.findUnique.mockResolvedValue(null);
    ctx.seedCheckout();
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
          paymentId: PAYMENT_ID,
          amount: 99,
          planName: 'Pro',
          billingCycle: 'YEARLY',
          provider: 'mercadopago',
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
      Object.assign(ctx.getPayment()!, {
        status: 'CONFIRMED',
        providerPaymentIntentId: MP_PAYMENT_ID,
      });

      await deliver();

      expect(ctx.mailService.sendPaymentApprovedEmail).not.toHaveBeenCalled();
    });

    it('valor divergente do gravado no checkout (não ativa) também não envia recibo', async () => {
      await ctx.deliver(paymentEvent({ amountInMinor: 1 }));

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
      expect(ctx.getEvent(`${MP_PAYMENT_ID}:approved:accredited`)).toMatchObject({
        status: 'PROCESSED',
      });
    });
  });

  describe('billing.plan-changed', () => {
    it('upgrade (planId anterior != novo) chama sendPlanChangedEmail com os dois nomes de plano', async () => {
      ctx.getPayment()!.planId = 'plan-b';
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
          paymentId: PAYMENT_ID,
          oldPlanId: 'plan-a',
          oldPlanName: 'Básico',
          newPlanId: 'plan-b',
          newPlanName: 'Premium',
        }),
      );
      expect(ctx.mailService.sendPaymentApprovedEmail).not.toHaveBeenCalled();
    });

    it('primeira assinatura (sem Subscription prévia) NÃO dispara plan-changed, só payment-approved', async () => {
      ctx.getPayment()!.planId = 'plan-b';
      ctx.prisma.plan.findUnique.mockResolvedValue(planNamed('plan-b', 'Premium'));

      await deliver();

      expect(ctx.mailService.sendPlanChangedEmail).not.toHaveBeenCalled();
      expect(ctx.mailService.sendPaymentApprovedEmail).toHaveBeenCalled();
    });

    it('renovação do mesmo plano (planId igual) NÃO dispara plan-changed, só payment-approved', async () => {
      ctx.getPayment()!.planId = 'plan-a';
      ctx.prisma.subscription.findUnique.mockResolvedValue({ planId: 'plan-a' });
      ctx.prisma.plan.findUnique.mockResolvedValue(planNamed('plan-a', 'Básico'));

      await deliver();

      expect(ctx.mailService.sendPlanChangedEmail).not.toHaveBeenCalled();
      expect(ctx.mailService.sendPaymentApprovedEmail).toHaveBeenCalled();
    });
  });

  describe('eventos sem confirmação', () => {
    it.each(['PENDING', 'FAILED'] as const)(
      'evento %s não dispara payment-approved nem plan-changed',
      async (status) => {
        await ctx.deliver(paymentEvent({ status }));

        expect(ctx.mailService.sendPaymentApprovedEmail).not.toHaveBeenCalled();
        expect(ctx.mailService.sendPlanChangedEmail).not.toHaveBeenCalled();
      },
    );
  });
});
