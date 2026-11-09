import { buildWebhookService, mpPayment } from './payments.webhook-test-utils';

// Issue [qa] payments: pagamento aprovado sem plano correspondente era descartado em silêncio.
// Corrigido junto com fix-payment-webhook-idempotency: agora há auditoria e o evento fica registrado.
describe('PaymentsService webhook com pagamento aprovado sem plano correspondente (QA)', () => {
  it('nao some em silencio: deixa auditoria PAYMENT_UNMATCHED_REFERENCE e o evento PROCESSED', async () => {
    const ctx = await buildWebhookService();
    ctx.prisma.plan.findUnique.mockResolvedValue(null);
    ctx.setProviderPayment(
      mpPayment({ id: 99, external_reference: 'user-1:plano-que-nao-existe' }),
    );

    await ctx.deliver('99');

    expect(ctx.prisma.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ action: 'PAYMENT_UNMATCHED_REFERENCE', entityId: '99' }),
    });
    expect(ctx.getEvent('mercadopago', '99:approved')).toMatchObject({ status: 'PROCESSED' });
    expect(ctx.prisma.payment.upsert).not.toHaveBeenCalled();
  });
});
