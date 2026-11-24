import { BadRequestException, NotFoundException } from '@nestjs/common';
import Stripe from 'stripe';
import { UnauthorizedException } from '@nestjs/common';
import {
  buildWebhookService,
  mpPayment,
  PLAN,
  STRIPE_WEBHOOK_SECRET,
} from './payments.webhook-test-utils';

// Cobre fix-payment-webhook-idempotency (#33/#284) e add-payment-webhook-reconciliation (#105).
// Usa um Prisma em memória: a sequência de notificações é real, não só contagem de chamadas.
describe('PaymentsService webhook do Mercado Pago: integridade', () => {
  let ctx: Awaited<ReturnType<typeof buildWebhookService>>;

  beforeEach(async () => {
    ctx = await buildWebhookService();
    ctx.prisma.plan.findUnique.mockResolvedValue(PLAN);
    // O PENDING do checkout é obrigatório para ativar (external_reference 'user-1:plan-1:chk-1').
    ctx.seedCheckout();
  });

  describe('idempotência por pagamento + status terminal (#33, #284)', () => {
    it('REPRODUÇÃO: Pix `pending` e depois `approved` do mesmo data.id ativa a assinatura', async () => {
      ctx.setProviderPayment(mpPayment({ status: 'pending' }));
      const first = await ctx.deliver('999');
      expect(first).toEqual({ received: true, duplicate: false });
      expect(ctx.prisma.subscription.upsert).not.toHaveBeenCalled();
      expect(ctx.eventCount()).toBe(0);

      ctx.setProviderPayment(mpPayment({ status: 'approved' }));
      const second = await ctx.deliver('999');

      expect(second).toEqual({ received: true, duplicate: false });
      expect(ctx.prisma.subscription.upsert).toHaveBeenCalledTimes(1);
      expect(ctx.getPayment('999')?.status).toBe('CONFIRMED');
      expect(ctx.getEvent('mercadopago', '999:approved')).toMatchObject({ status: 'PROCESSED' });
    });

    it('aprovado grava o período corrente na assinatura e no pagamento (#101)', async () => {
      ctx.setProviderPayment(mpPayment({ status: 'approved' }));
      await ctx.deliver('999');

      const { update, create } = ctx.prisma.subscription.upsert.mock.calls[0][0];
      for (const data of [update, create]) {
        expect(data.provider).toBe('mercadopago');
        expect(data.currentPeriodStart).toBeInstanceOf(Date);
        expect(data.currentPeriodEnd).toEqual(data.expiresAt);
      }
      expect(ctx.getPayment('999')).toMatchObject({
        periodStart: update.currentPeriodStart,
        periodEnd: update.currentPeriodEnd,
      });
    });

    it.each(['pending', 'in_process', 'authorized', 'rejected', 'cancelled', 'in_mediation'])(
      'status não terminal "%s" responde 200 sem gravar evento nem efeito',
      async (status) => {
        ctx.setProviderPayment(mpPayment({ status }));

        const result = await ctx.deliver('999');

        expect(result).toEqual({ received: true, duplicate: false });
        expect(ctx.eventCount()).toBe(0);
        expect(ctx.prisma.subscription.upsert).not.toHaveBeenCalled();
        expect(ctx.prisma.payment.upsert).not.toHaveBeenCalled();
      },
    );

    it('a mesma aprovação entregue duas vezes: a segunda é duplicate e não repete efeito', async () => {
      ctx.setProviderPayment(mpPayment());

      const first = await ctx.deliver('999');
      const second = await ctx.deliver('999');

      expect(first).toEqual({ received: true, duplicate: false });
      expect(second).toEqual({ received: true, duplicate: true });
      expect(ctx.prisma.subscription.upsert).toHaveBeenCalledTimes(1);
      // O Mercado Pago promove o PENDING do checkout (update), nunca faz upsert pelo id do provedor.
      expect(ctx.prisma.payment.update).toHaveBeenCalledTimes(1);
      expect(ctx.prisma.payment.upsert).not.toHaveBeenCalled();
    });

    it('entregas simultâneas: só uma aplica o efeito (claim atômico do evento)', async () => {
      ctx.setProviderPayment(mpPayment());

      const results = await Promise.all([ctx.deliver('999', 'req-a'), ctx.deliver('999', 'req-b')]);

      expect(results.filter((r) => r.duplicate)).toHaveLength(1);
      expect(ctx.prisma.subscription.upsert).toHaveBeenCalledTimes(1);
      // O Mercado Pago promove o PENDING do checkout (update), nunca faz upsert pelo id do provedor.
      expect(ctx.prisma.payment.update).toHaveBeenCalledTimes(1);
      expect(ctx.prisma.payment.upsert).not.toHaveBeenCalled();
    });

    it('nunca confia no corpo: o status vem da API (corpo sugere approved, API diz rejected)', async () => {
      ctx.setProviderPayment(mpPayment({ status: 'rejected' }));

      await ctx.deliver('999');

      expect(ctx.fetchMock).toHaveBeenCalledWith(
        'https://api.mercadopago.com/v1/payments/999',
        expect.anything(),
      );
      expect(ctx.prisma.subscription.upsert).not.toHaveBeenCalled();
      expect(ctx.eventCount()).toBe(0);
    });

    it('a chave do evento usa o id e o status reais da API', async () => {
      ctx.setProviderPayment(mpPayment({ id: 555 }));

      await ctx.deliver('777');

      expect(ctx.getEvent('mercadopago', '555:approved')).toBeDefined();
      expect(ctx.getEvent('mercadopago', '777:approved')).toBeUndefined();
    });

    it('Payment já CONFIRMED sem evento (linha anterior à mudança de chave): não estende a assinatura', async () => {
      ctx.seedPayment('999', { userId: 'user-1', status: 'CONFIRMED' });
      ctx.setProviderPayment(mpPayment());

      const result = await ctx.deliver('999');

      expect(result).toEqual({ received: true, duplicate: false });
      expect(ctx.prisma.subscription.upsert).not.toHaveBeenCalled();
      // Não reativa, mas devolve a conversão: ela pode ter falhado depois do commit da 1ª entrega
      // (recordConversion é idempotente, então refazê-la é seguro).
      expect(ctx.referrals.recordConversion).toHaveBeenCalledTimes(1);
      expect(ctx.referrals.recordConversion).toHaveBeenCalledWith(
        expect.objectContaining({ userId: 'user-1', paymentId: ctx.getPayment('999')?.id }),
      );
      expect(ctx.getEvent('mercadopago', '999:approved')).toMatchObject({ status: 'PROCESSED' });
    });

    it('uma segunda compra (outro id) do mesmo plano é pagamento novo e ativa', async () => {
      ctx.seedCheckout({ id: 'chk-2' });
      ctx.setProviderPayment(mpPayment({ id: 1 }));
      await ctx.deliver('1');
      ctx.setProviderPayment(mpPayment({ id: 2, external_reference: 'user-1:plan-1:chk-2' }));
      await ctx.deliver('2');

      expect(ctx.prisma.subscription.upsert).toHaveBeenCalledTimes(2);
    });
  });

  describe('registro antes de processar e falha rastreável (#105)', () => {
    it('falha no meio: evento fica FAILED com lastError, sem efeito parcial, e o erro sobe (provedor reentrega)', async () => {
      ctx.setProviderPayment(mpPayment());
      ctx.prisma.subscription.upsert.mockRejectedValueOnce(new Error('db caiu'));

      await expect(ctx.deliver('999')).rejects.toThrow('db caiu');

      expect(ctx.getEvent('mercadopago', '999:approved')).toMatchObject({
        status: 'FAILED',
        lastError: 'db caiu',
        attempts: 1,
        processedAt: null,
      });
      expect(ctx.getPayment('999')).toBeUndefined();
    });

    it('a reentrega seguinte à falha é processada e o evento vira PROCESSED com attempts 2', async () => {
      ctx.setProviderPayment(mpPayment());
      ctx.prisma.subscription.upsert.mockRejectedValueOnce(new Error('db caiu'));
      await expect(ctx.deliver('999')).rejects.toThrow();

      const result = await ctx.deliver('999');

      expect(result).toEqual({ received: true, duplicate: false });
      expect(ctx.getEvent('mercadopago', '999:approved')).toMatchObject({
        status: 'PROCESSED',
        attempts: 2,
        lastError: null,
      });
      expect(ctx.prisma.subscription.upsert).toHaveBeenCalledTimes(2);
      expect(ctx.getPayment('999')?.status).toBe('CONFIRMED');
    });

    it('lastError é truncado e nunca carrega o objeto de erro inteiro', async () => {
      ctx.setProviderPayment(mpPayment());
      ctx.prisma.subscription.upsert.mockRejectedValueOnce(new Error('x'.repeat(2000)));

      await expect(ctx.deliver('999')).rejects.toThrow();

      const lastError = ctx.getEvent('mercadopago', '999:approved')?.lastError as string;
      expect(lastError.length).toBeLessThanOrEqual(500);
    });

    it('o evento é gravado (RECEIVED) antes de qualquer efeito', async () => {
      ctx.setProviderPayment(mpPayment());
      const order: string[] = [];
      const realUpsert = ctx.prisma.webhookEvent.upsert.getMockImplementation()!;
      ctx.prisma.webhookEvent.upsert.mockImplementationOnce(async (args) => {
        order.push('evento');
        return realUpsert(args);
      });
      ctx.prisma.subscription.upsert.mockImplementationOnce(async () => {
        order.push('efeito');
      });

      await ctx.deliver('999');

      expect(order).toEqual(['evento', 'efeito']);
    });

    it('o evento guarda só ids e status: nenhuma coluna de corpo bruto é gravada', async () => {
      ctx.setProviderPayment(mpPayment({ payer: { email: 'pessoa@exemplo.com' } }));

      await ctx.deliver('999');

      const [{ create }] = ctx.prisma.webhookEvent.upsert.mock.calls[0];
      expect(Object.keys(create).sort()).toEqual([
        'attempts',
        'externalEventId',
        'provider',
        'status',
      ]);
      expect(JSON.stringify(ctx.getEvent('mercadopago', '999:approved'))).not.toContain(
        'pessoa@exemplo.com',
      );
    });

    it('falha ao marcar FAILED não mascara o erro original', async () => {
      ctx.setProviderPayment(mpPayment());
      ctx.prisma.subscription.upsert.mockRejectedValueOnce(new Error('erro original'));
      ctx.prisma.webhookEvent.update.mockRejectedValueOnce(new Error('segunda falha'));

      await expect(ctx.deliver('999')).rejects.toThrow('erro original');
    });
  });

  describe('valor e moeda contra o plano (#33)', () => {
    const expectNotActivated = () => {
      expect(ctx.prisma.subscription.upsert).not.toHaveBeenCalled();
      expect(ctx.getPayment('999')).toBeUndefined();
    };

    it('valor menor que o preço: não ativa, audita PAYMENT_AMOUNT_MISMATCH e responde 200', async () => {
      ctx.setProviderPayment(mpPayment({ transaction_amount: 1 }));

      const result = await ctx.deliver('999');

      expect(result).toEqual({ received: true, duplicate: false });
      expectNotActivated();
      expect(ctx.prisma.auditLog.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ action: 'PAYMENT_AMOUNT_MISMATCH', entityId: '999' }),
      });
      expect(ctx.getEvent('mercadopago', '999:approved')).toMatchObject({ status: 'PROCESSED' });
    });

    it('valor maior que o preço também é divergência (não ativa)', async () => {
      ctx.setProviderPayment(mpPayment({ transaction_amount: 500 }));
      await ctx.deliver('999');
      expectNotActivated();
    });

    it('moeda diferente de BRL: não ativa e audita', async () => {
      ctx.setProviderPayment(mpPayment({ currency_id: 'USD' }));
      await ctx.deliver('999');
      expectNotActivated();
      expect(ctx.prisma.auditLog.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ action: 'PAYMENT_AMOUNT_MISMATCH' }),
      });
    });

    it('moeda ausente na resposta: não ativa', async () => {
      ctx.setProviderPayment(mpPayment({ currency_id: undefined }));
      await ctx.deliver('999');
      expectNotActivated();
    });

    it('valor exato: ativa', async () => {
      ctx.setProviderPayment(mpPayment({ transaction_amount: 99 }));
      await ctx.deliver('999');
      expect(ctx.prisma.subscription.upsert).toHaveBeenCalledTimes(1);
    });

    it('erro de ponto flutuante (19.9 x 1990) não reprova', async () => {
      ctx.prisma.plan.findUnique.mockResolvedValue({ ...PLAN, priceInCents: 1990 });
      ctx.setProviderPayment(mpPayment({ transaction_amount: 19.9 }));
      await ctx.deliver('999');
      expect(ctx.prisma.subscription.upsert).toHaveBeenCalledTimes(1);
    });

    it('preço com desconto de indicação (valor cobrado no checkout) é aceito', async () => {
      const discounted = await buildWebhookService({ referralFinalCents: 8910 });
      discounted.prisma.plan.findUnique.mockResolvedValue(PLAN);
      discounted.seedCheckout();
      discounted.setProviderPayment(mpPayment({ transaction_amount: 89.1 }));

      await discounted.deliver('999');

      expect(discounted.prisma.subscription.upsert).toHaveBeenCalledTimes(1);
      expect(discounted.referrals.recordConversion).toHaveBeenCalledWith(
        expect.objectContaining({ userId: 'user-1', planPriceInCents: 9900, paidCents: 8910 }),
      );
    });

    it('se a conversão de indicação falhar, o evento volta a FAILED e a reentrega refaz só a conversão', async () => {
      ctx.setProviderPayment(mpPayment());
      ctx.referrals.recordConversion.mockRejectedValueOnce(new Error('indicação fora do ar'));

      await expect(ctx.deliver('999')).rejects.toThrow('indicação fora do ar');

      // O dinheiro já foi tratado e fica assim; só o evento reabre para a reentrega.
      expect(ctx.getPayment('999')?.status).toBe('CONFIRMED');
      expect(ctx.getEvent('mercadopago', '999:approved')).toMatchObject({
        status: 'FAILED',
        lastError: 'indicação fora do ar',
      });

      // Reentrega do provedor: não reativa o plano, mas a conversão é tentada de novo e agora passa.
      await expect(ctx.deliver('999', 'req-2')).resolves.toEqual({
        received: true,
        duplicate: false,
      });

      expect(ctx.prisma.subscription.upsert).toHaveBeenCalledTimes(1);
      expect(ctx.referrals.recordConversion).toHaveBeenCalledTimes(2);
      expect(ctx.referrals.recordConversion).toHaveBeenLastCalledWith(
        expect.objectContaining({ userId: 'user-1', paymentId: ctx.getPayment('999')?.id }),
      );
      expect(ctx.getEvent('mercadopago', '999:approved')).toMatchObject({ status: 'PROCESSED' });
    });
  });

  describe('referência ou plano desconhecido', () => {
    it.each([
      ['sem external_reference', { external_reference: null }],
      ['formato inválido', { external_reference: 'so-um-pedaco' }],
    ])('%s: não ativa, audita PAYMENT_UNMATCHED_REFERENCE e marca PROCESSED', async (_n, extra) => {
      ctx.setProviderPayment(mpPayment(extra));

      await ctx.deliver('999');

      expect(ctx.prisma.subscription.upsert).not.toHaveBeenCalled();
      expect(ctx.prisma.auditLog.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ action: 'PAYMENT_UNMATCHED_REFERENCE', entityId: '999' }),
      });
      expect(ctx.getEvent('mercadopago', '999:approved')).toMatchObject({ status: 'PROCESSED' });
    });

    it('plano inexistente: não ativa e audita', async () => {
      ctx.prisma.plan.findUnique.mockResolvedValue(null);
      ctx.setProviderPayment(mpPayment());

      await ctx.deliver('999');

      expect(ctx.prisma.subscription.upsert).not.toHaveBeenCalled();
      expect(ctx.prisma.auditLog.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ action: 'PAYMENT_UNMATCHED_REFERENCE' }),
      });
    });
  });

  describe('reembolso e chargeback revogam o plano (#33)', () => {
    beforeEach(() => {
      ctx.seedPayment('999', { userId: 'user-1', status: 'CONFIRMED', createdAt: new Date(1000) });
      ctx.prisma.subscription.findUnique.mockResolvedValue({ planId: 'plan-1' });
    });

    it('refunded de pagamento CONFIRMED: Payment REFUNDED, revoga, audita, evento "999:refunded"', async () => {
      ctx.setProviderPayment(mpPayment({ status: 'refunded' }));

      const result = await ctx.deliver('999');

      expect(result).toEqual({ received: true, duplicate: false });
      expect(ctx.getPayment('999')?.status).toBe('REFUNDED');
      expect(ctx.planAccess.revokePaidPlan).toHaveBeenCalledWith('user-1', ctx.transactions[0]);
      expect(ctx.prisma.auditLog.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ action: 'PAYMENT_REFUNDED', userId: 'user-1' }),
      });
      expect(ctx.getEvent('mercadopago', '999:refunded')).toMatchObject({ status: 'PROCESSED' });
    });

    it('charged_back: Payment REFUNDED, revoga e audita PAYMENT_CHARGED_BACK', async () => {
      ctx.setProviderPayment(mpPayment({ status: 'charged_back' }));

      await ctx.deliver('999');

      expect(ctx.getPayment('999')?.status).toBe('REFUNDED');
      expect(ctx.planAccess.revokePaidPlan).toHaveBeenCalledTimes(1);
      expect(ctx.prisma.auditLog.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ action: 'PAYMENT_CHARGED_BACK' }),
      });
      expect(ctx.getEvent('mercadopago', '999:charged_back')).toBeDefined();
    });

    it('renovação mais recente preserva o plano: marca REFUNDED mas não revoga', async () => {
      ctx.prisma.payment.findFirst.mockResolvedValueOnce({ id: 'pay-novo' });
      ctx.setProviderPayment(mpPayment({ status: 'refunded' }));

      await ctx.deliver('999');

      expect(ctx.getPayment('999')?.status).toBe('REFUNDED');
      expect(ctx.planAccess.revokePaidPlan).not.toHaveBeenCalled();
    });

    it('trava a assinatura antes de checar a renovação (renovação concorrente não é revogada)', async () => {
      ctx.setProviderPayment(mpPayment({ status: 'refunded' }));

      await ctx.deliver('999');

      const lock = ctx.prisma.$queryRaw.mock.invocationCallOrder[0];
      const renewalCheck = ctx.prisma.payment.findFirst.mock.invocationCallOrder[0];
      expect(lock).toBeLessThan(renewalCheck);
    });

    it('"renovação mais recente" é a de confirmação mais recente, não a de checkout mais recente', async () => {
      ctx.setProviderPayment(mpPayment({ status: 'refunded' }));

      await ctx.deliver('999');

      // Sem confirmedAt (linha antiga), a referência cai no createdAt.
      expect(ctx.prisma.payment.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            OR: [
              { confirmedAt: { gt: new Date(1000) } },
              { confirmedAt: null, createdAt: { gt: new Date(1000) } },
            ],
          }),
        }),
      );
    });

    it('com confirmedAt gravado, ele (e não o createdAt do checkout) é a referência', async () => {
      ctx.seedPayment('999', {
        userId: 'user-1',
        status: 'CONFIRMED',
        createdAt: new Date(1000),
        confirmedAt: new Date(5000),
      });
      ctx.setProviderPayment(mpPayment({ status: 'refunded' }));

      await ctx.deliver('999');

      expect(ctx.prisma.payment.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            OR: [
              { confirmedAt: { gt: new Date(5000) } },
              { confirmedAt: null, createdAt: { gt: new Date(5000) } },
            ],
          }),
        }),
      );
    });

    it('assinatura já está em outro plano: não revoga', async () => {
      ctx.prisma.subscription.findUnique.mockResolvedValue({ planId: 'outro-plano' });
      ctx.setProviderPayment(mpPayment({ status: 'refunded' }));

      await ctx.deliver('999');

      expect(ctx.planAccess.revokePaidPlan).not.toHaveBeenCalled();
    });

    it('reembolso entregue duas vezes: revogação e auditoria uma única vez', async () => {
      ctx.setProviderPayment(mpPayment({ status: 'refunded' }));

      await ctx.deliver('999');
      const second = await ctx.deliver('999');

      expect(second).toEqual({ received: true, duplicate: true });
      expect(ctx.planAccess.revokePaidPlan).toHaveBeenCalledTimes(1);
      expect(ctx.prisma.auditLog.create).toHaveBeenCalledTimes(1);
    });

    it('aprovado depois do reembolso (ordem invertida) aplica o estado real: nada é reativado', async () => {
      // A notificação "approved" chega atrasada, mas a API já diz refunded.
      ctx.setProviderPayment(mpPayment({ status: 'refunded' }));

      await ctx.deliver('999');

      expect(ctx.prisma.subscription.upsert).not.toHaveBeenCalled();
      expect(ctx.getEvent('mercadopago', '999:approved')).toBeUndefined();
    });
  });

  describe('reembolso sem Payment confirmado', () => {
    it('não altera assinatura nem Payment e grava o evento', async () => {
      ctx.setProviderPayment(mpPayment({ status: 'refunded' }));

      await ctx.deliver('999');

      expect(ctx.planAccess.revokePaidPlan).not.toHaveBeenCalled();
      expect(ctx.prisma.payment.update).not.toHaveBeenCalled();
      expect(ctx.getEvent('mercadopago', '999:refunded')).toMatchObject({ status: 'PROCESSED' });
    });

    it('Payment PENDING também não é revogado', async () => {
      ctx.seedPayment('999', { userId: 'user-1', status: 'PENDING' });
      ctx.setProviderPayment(mpPayment({ status: 'refunded' }));

      await ctx.deliver('999');

      expect(ctx.planAccess.revokePaidPlan).not.toHaveBeenCalled();
    });
  });

  describe('regras preservadas', () => {
    it('assinatura inválida: 401 sem tocar no banco nem consultar a API', async () => {
      await expect(
        ctx.service.handleMercadoPagoWebhook({
          dataId: '999',
          xRequestId: 'req-1',
          xSignature: `ts=${Math.floor(Date.now() / 1000)},v1=${'a'.repeat(64)}`,
        }),
      ).rejects.toThrow('Assinatura do webhook inválida');

      expect(ctx.prisma.webhookEvent.upsert).not.toHaveBeenCalled();
      expect(ctx.fetchMock).not.toHaveBeenCalled();
    });

    it('assinatura válida mas fora da janela de replay: 401 genérico, sem vazar o motivo', async () => {
      const { buildSignature } = await import('./payments.webhook-test-utils');
      const oldTs = String(Math.floor(Date.now() / 1000) - 3 * 24 * 60 * 60);

      const attempt = ctx.service.handleMercadoPagoWebhook({
        dataId: '999',
        xRequestId: 'req-1',
        xSignature: buildSignature('999', 'req-1', oldTs),
      });

      await expect(attempt).rejects.toThrow('Assinatura do webhook inválida');
      await expect(attempt).rejects.not.toThrow(/janela|replay|timestamp|ts/i);
      expect(ctx.fetchMock).not.toHaveBeenCalled();
      expect(ctx.prisma.webhookEvent.upsert).not.toHaveBeenCalled();
    });
  });

  describe('reprocessamento por ADMIN (#105)', () => {
    it('reprocessa evento FAILED sem duplicar efeito e audita a ação', async () => {
      ctx.seedEvent('mercadopago', '999:approved', { status: 'FAILED', lastError: 'db caiu' });
      const event = ctx.getEvent('mercadopago', '999:approved')!;
      ctx.setProviderPayment(mpPayment());

      const result = await ctx.service.reprocessWebhookEvent(event.id, 'admin-1');

      expect(result).toEqual({ reprocessed: true, status: 'PROCESSED' });
      expect(ctx.getEvent('mercadopago', '999:approved')).toMatchObject({
        status: 'PROCESSED',
        attempts: 2,
      });
      expect(ctx.prisma.subscription.upsert).toHaveBeenCalledTimes(1);
      expect(ctx.prisma.auditLog.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          action: 'WEBHOOK_EVENT_REPROCESSED',
          entity: 'WebhookEvent',
          entityId: event.id,
          userId: 'admin-1',
        }),
      });
    });

    it('reprocessar duas vezes não duplica o efeito (Payment já CONFIRMED)', async () => {
      ctx.seedEvent('mercadopago', '999:approved', { status: 'FAILED' });
      const event = ctx.getEvent('mercadopago', '999:approved')!;
      ctx.setProviderPayment(mpPayment());

      await ctx.service.reprocessWebhookEvent(event.id, 'admin-1');
      await expect(ctx.service.reprocessWebhookEvent(event.id, 'admin-1')).rejects.toThrow(
        BadRequestException,
      );

      expect(ctx.prisma.subscription.upsert).toHaveBeenCalledTimes(1);
    });

    it('só reprocessa evento FAILED', async () => {
      ctx.seedEvent('mercadopago', '999:approved', { status: 'PROCESSED' });
      const event = ctx.getEvent('mercadopago', '999:approved')!;

      await expect(ctx.service.reprocessWebhookEvent(event.id, 'admin-1')).rejects.toThrow(
        BadRequestException,
      );
      expect(ctx.fetchMock).not.toHaveBeenCalled();
    });

    it('evento inexistente: 404', async () => {
      await expect(ctx.service.reprocessWebhookEvent('nao-existe', 'admin-1')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('evento de outro provedor não é reprocessado por este fluxo', async () => {
      ctx.seedEvent('stripe', 'evt_1', { status: 'FAILED' });
      const event = ctx.getEvent('stripe', 'evt_1')!;

      await expect(ctx.service.reprocessWebhookEvent(event.id, 'admin-1')).rejects.toThrow(
        BadRequestException,
      );
    });

    it('se a falha persiste, o evento segue FAILED e o erro sobe', async () => {
      ctx.seedEvent('mercadopago', '999:approved', { status: 'FAILED' });
      const event = ctx.getEvent('mercadopago', '999:approved')!;
      ctx.setProviderPayment(mpPayment());
      ctx.prisma.subscription.upsert.mockRejectedValueOnce(new Error('ainda caído'));

      await expect(ctx.service.reprocessWebhookEvent(event.id, 'admin-1')).rejects.toThrow(
        'ainda caído',
      );

      expect(ctx.getEvent('mercadopago', '999:approved')).toMatchObject({
        status: 'FAILED',
        lastError: 'ainda caído',
      });
    });

    it('se o estado real mudou desde a falha, o evento antigo vira IGNORED e o novo estado é processado', async () => {
      ctx.seedEvent('mercadopago', '999:approved', { status: 'FAILED' });
      const event = ctx.getEvent('mercadopago', '999:approved')!;
      ctx.setProviderPayment(mpPayment({ status: 'refunded' }));

      await ctx.service.reprocessWebhookEvent(event.id, 'admin-1');

      expect(ctx.getEvent('mercadopago', '999:approved')).toMatchObject({ status: 'IGNORED' });
      expect(ctx.getEvent('mercadopago', '999:refunded')).toMatchObject({ status: 'PROCESSED' });
    });
  });

  describe('correlação obrigatória com o Payment criado no checkout (id da transação + IP + plano)', () => {
    const PENDING_REF = 'pending:chk-1';
    const expectUnmatched = () => {
      expect(ctx.prisma.subscription.upsert).not.toHaveBeenCalled();
      expect(ctx.prisma.payment.upsert).not.toHaveBeenCalled();
      expect(ctx.getPayment('999')).toBeUndefined();
      expect(ctx.prisma.auditLog.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ action: 'PAYMENT_UNMATCHED_REFERENCE', entityId: '999' }),
      });
      expect(ctx.getEvent('mercadopago', '999:approved')).toMatchObject({ status: 'PROCESSED' });
    };

    it('approved promove a linha PENDING do checkout: mesmo Payment.id, IP preservado, externalReference vira o id do provedor', async () => {
      ctx.seedCheckout({ ipAddress: '203.0.113.7' });
      ctx.setProviderPayment(mpPayment());

      await ctx.deliver('999');

      expect(ctx.getPayment('999')).toMatchObject({
        id: 'chk-1',
        status: 'CONFIRMED',
        ipAddress: '203.0.113.7',
        planId: 'plan-1',
        amount: 99,
        confirmedAt: expect.any(Date),
      });
      expect(ctx.getPayment(PENDING_REF)).toBeUndefined();
      expect(ctx.prisma.payment.upsert).not.toHaveBeenCalled();
      expect(ctx.referrals.recordConversion).toHaveBeenCalledWith(
        expect.objectContaining({ paymentId: 'chk-1' }),
      );
    });

    it('3º segmento de outro usuário: não ativa, não sequestra o PENDING, audita UNMATCHED', async () => {
      ctx.seedCheckout({ userId: 'user-OUTRO' });
      ctx.setProviderPayment(mpPayment());

      await ctx.deliver('999');

      expectUnmatched();
      expect(ctx.getPayment(PENDING_REF)).toMatchObject({ id: 'chk-1', status: 'PENDING' });
    });

    it('PENDING inexistente (3º segmento aponta para id que não existe): não ativa', async () => {
      ctx.setProviderPayment(mpPayment({ external_reference: 'user-1:plan-1:nao-existe' }));

      await ctx.deliver('999');

      expectUnmatched();
    });

    it('PENDING de outro plano (2º segmento diverge do planId gravado no checkout): não ativa', async () => {
      ctx.seedCheckout({ planId: 'plan-OUTRO' });
      ctx.setProviderPayment(mpPayment());

      await ctx.deliver('999');

      expectUnmatched();
    });

    it('PENDING sem planId (linha anterior à coluna): falha fechado, não ativa', async () => {
      ctx.seedCheckout({ planId: undefined });
      ctx.setProviderPayment(mpPayment());

      await ctx.deliver('999');

      expectUnmatched();
    });

    it('PENDING que já não está PENDING (FAILED): não ativa', async () => {
      ctx.seedCheckout({ status: 'FAILED' });
      ctx.setProviderPayment(mpPayment());

      await ctx.deliver('999');

      expectUnmatched();
    });

    it('PENDING de outro provedor (Stripe) com o mesmo id: não ativa pelo Mercado Pago', async () => {
      ctx.seedCheckout({ provider: 'stripe' });
      ctx.setProviderPayment(mpPayment());

      await ctx.deliver('999');

      expectUnmatched();
    });

    it('referência antiga de 2 segmentos: não ativa mais (fica auditada para tratamento manual)', async () => {
      ctx.setProviderPayment(mpPayment({ external_reference: 'user-1:plan-1' }));

      await ctx.deliver('999');

      expectUnmatched();
    });

    it('segundo pagamento aprovado (outro id do provedor) sobre a mesma preferência não ativa de novo', async () => {
      ctx.setProviderPayment(mpPayment({ id: 1 }));
      await ctx.deliver('1');
      ctx.setProviderPayment(mpPayment({ id: 2 }));
      await ctx.deliver('2');

      expect(ctx.getPayment('1')).toMatchObject({ id: 'chk-1', status: 'CONFIRMED' });
      expect(ctx.getPayment('2')).toBeUndefined();
      expect(ctx.prisma.subscription.upsert).toHaveBeenCalledTimes(1);
      expect(ctx.prisma.auditLog.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ action: 'PAYMENT_UNMATCHED_REFERENCE', entityId: '2' }),
      });
    });

    it('linha local inesperada com o id do provedor em outro estado (FAILED): não ativa e não colide com o índice único', async () => {
      ctx.seedPayment('999', { userId: 'user-1', status: 'FAILED' });
      ctx.setProviderPayment(mpPayment());

      await ctx.deliver('999');

      expect(ctx.prisma.subscription.upsert).not.toHaveBeenCalled();
      expect(ctx.getPayment('999')).toMatchObject({ status: 'FAILED' });
      expect(ctx.getPayment(PENDING_REF)).toMatchObject({ status: 'PENDING' });
    });

    it('o IP nunca é lido do webhook: a assinatura/headers do provedor não alimentam ipAddress', async () => {
      ctx.setProviderPayment(mpPayment());

      await ctx.deliver('999');

      expect(ctx.getPayment('999')?.ipAddress).toBeUndefined();
    });
  });

  describe('approved depois de reversão: nunca reativa (achado 3 da auditoria)', () => {
    it('Payment local já REFUNDED: approved é no-op registrado, plano não reativa e estado terminal permanece', async () => {
      ctx.seedPayment('999', { userId: 'user-1', status: 'REFUNDED', createdAt: new Date(1000) });
      ctx.setProviderPayment(mpPayment());

      const result = await ctx.deliver('999');

      expect(result).toEqual({ received: true, duplicate: false });
      expect(ctx.prisma.subscription.upsert).not.toHaveBeenCalled();
      expect(ctx.getPayment('999')).toMatchObject({ status: 'REFUNDED' });
      expect(ctx.getPayment('pending:chk-1')).toMatchObject({ status: 'PENDING' });
      expect(ctx.prisma.auditLog.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          action: 'PAYMENT_APPROVED_AFTER_REVERSAL',
          entityId: '999',
          userId: 'user-1',
        }),
      });
      expect(ctx.getEvent('mercadopago', '999:approved')).toMatchObject({ status: 'PROCESSED' });
      expect(ctx.referrals.recordConversion).not.toHaveBeenCalled();
    });

    it('chargeback já processado sem Payment local: approved tardio é no-op registrado', async () => {
      ctx.seedEvent('mercadopago', '999:charged_back', { status: 'PROCESSED' });
      ctx.setProviderPayment(mpPayment());

      await ctx.deliver('999');

      expect(ctx.prisma.subscription.upsert).not.toHaveBeenCalled();
      expect(ctx.getPayment('pending:chk-1')).toMatchObject({ status: 'PENDING' });
      expect(ctx.prisma.auditLog.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ action: 'PAYMENT_APPROVED_AFTER_REVERSAL' }),
      });
    });

    it('reversão com evento ainda FAILED/RECEIVED não bloqueia o approved (só PROCESSED conta)', async () => {
      ctx.seedEvent('mercadopago', '999:refunded', { status: 'FAILED' });
      ctx.setProviderPayment(mpPayment());

      await ctx.deliver('999');

      expect(ctx.prisma.subscription.upsert).toHaveBeenCalledTimes(1);
    });
  });

  describe('corrida approved x refunded (achado 4 da auditoria): serialização por pagamento', () => {
    // O Prisma em memória não tem concorrência real de banco: o `$executeRaw` do `tx` modela
    // o `pg_advisory_xact_lock` (exclusão mútua por chave até o fim da transação). Isto prova
    // que o código PEDE o lock com a mesma chave nos dois fluxos e que, dada essa semântica,
    // a decisão fica correta; a semântica do lock em si só o Postgres real prova.
    const gate = () => {
      let open!: () => void;
      const promise = new Promise<void>((resolve) => {
        open = resolve;
      });
      return { promise, open };
    };
    const tick = () => new Promise((resolve) => setImmediate(resolve));

    it('os dois fluxos pedem o MESMO lock (chave do pagamento no provedor) dentro da transação', async () => {
      ctx.seedPayment('999', { userId: 'user-1', status: 'CONFIRMED', createdAt: new Date(1000) });
      ctx.prisma.subscription.findUnique.mockResolvedValue({ planId: 'plan-1' });

      ctx.setProviderPayment(mpPayment({ status: 'refunded' }));
      await ctx.deliver('999');
      ctx.setProviderPayment(mpPayment({ status: 'approved' }));
      await ctx.deliver('999');

      expect(ctx.lockKeys).toEqual(['mercadopago:999', 'mercadopago:999']);
    });

    it('approved ainda não commitou quando o refunded chega: o refunded espera, vê CONFIRMED e revoga (plano NÃO fica ativo)', async () => {
      const g = gate();
      ctx.prisma.subscription.upsert.mockImplementationOnce(async () => {
        await g.promise; // approved parado no meio da transação, antes de gravar o Payment
      });

      ctx.setProviderPayment(mpPayment({ status: 'approved' }));
      const approved = ctx.deliver('999', 'req-a');
      await tick();
      ctx.setProviderPayment(mpPayment({ status: 'refunded' }));
      const refunded = ctx.deliver('999', 'req-b');
      await tick();

      // Sem o lock, o refunded já teria terminado aqui com "nada a fazer". (O status do evento não serve
      // de sinal: o claim `PROCESSED` do refunded já está visível neste fake, mas no Postgres só vale no
      // commit.) O que prova a espera é o efeito: nada revogado e o Payment ainda não gravado.
      expect(ctx.getPayment('999')).toBeUndefined();
      expect(ctx.planAccess.revokePaidPlan).not.toHaveBeenCalled();

      g.open();
      await Promise.all([approved, refunded]);

      expect(ctx.getPayment('999')).toMatchObject({ status: 'REFUNDED' });
      expect(ctx.planAccess.revokePaidPlan).toHaveBeenCalledTimes(1);
      expect(ctx.getEvent('mercadopago', '999:refunded')).toMatchObject({ status: 'PROCESSED' });
    });

    it('refunded commitou primeiro sem Payment local; approved (buscado antes do reembolso) chega depois: no-op, plano NÃO ativo', async () => {
      ctx.setProviderPayment(mpPayment({ status: 'refunded' }));
      await ctx.deliver('999');
      expect(ctx.getEvent('mercadopago', '999:refunded')).toMatchObject({ status: 'PROCESSED' });

      // O approved foi consultado na API antes do reembolso e só agora entra na transação.
      ctx.setProviderPayment(mpPayment({ status: 'approved' }));
      await ctx.deliver('999');

      expect(ctx.prisma.subscription.upsert).not.toHaveBeenCalled();
      expect(ctx.getPayment('999')).toBeUndefined();
      expect(ctx.prisma.auditLog.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ action: 'PAYMENT_APPROVED_AFTER_REVERSAL' }),
      });
    });

    it('o lock é liberado quando a transação falha: a reentrega seguinte não trava', async () => {
      ctx.prisma.subscription.upsert.mockRejectedValueOnce(new Error('db caiu'));
      ctx.setProviderPayment(mpPayment());

      await expect(ctx.deliver('999')).rejects.toThrow('db caiu');
      await expect(ctx.deliver('999')).resolves.toEqual({ received: true, duplicate: false });

      expect(ctx.prisma.subscription.upsert).toHaveBeenCalledTimes(2);
    });
  });

  describe('leituras dentro da transação usam o tx (achado 2 da auditoria)', () => {
    it('acceptedPaidCents recebe o cliente transacional, não o prisma padrão (sem 2ª conexão do pool)', async () => {
      ctx.setProviderPayment(mpPayment());

      await ctx.deliver('999');

      expect(ctx.referrals.acceptedPaidCents).toHaveBeenCalledTimes(1);
      const txArg = ctx.referrals.acceptedPaidCents.mock.calls[0][2];
      expect(txArg).toBe(ctx.transactions[0]);
      expect(txArg).not.toBe(ctx.prisma);
    });
  });

  describe('fetchRealPayment valida o id antes de montar a URL', () => {
    it.each(['../v1/users/me', '123?x=1', '12/34', '', '1e3', '-5', ' 7'])(
      'id "%s" não vira requisição (400) mesmo com assinatura válida',
      async (dataId) => {
        ctx.setProviderPayment(mpPayment());

        await expect(ctx.deliver(dataId)).rejects.toThrow(BadRequestException);

        expect(ctx.fetchMock).not.toHaveBeenCalled();
        expect(ctx.eventCount()).toBe(0);
      },
    );
  });
});

// Stripe com o StripeProvider verdadeiro: assinatura e tolerância de timestamp são as do SDK (HMAC sobre o corpo
// bruto), não um dublê. Nada disso pode ler o banco nem gravar WebhookEvent antes de a assinatura passar.
describe('PaymentsService webhook da Stripe: integridade da assinatura', () => {
  let ctx: Awaited<ReturnType<typeof buildWebhookService>>;
  const payload = JSON.stringify({
    id: 'evt_sig_1',
    object: 'event',
    type: 'customer.created',
    data: { object: { id: 'cus_1', email: 'pessoa@example.com' } },
  });
  const signed = (body: string, timestamp?: number, secret = STRIPE_WEBHOOK_SECRET) =>
    Stripe.webhooks.generateTestHeaderString({ payload: body, secret, timestamp });
  const nowSeconds = () => Math.floor(Date.now() / 1000);

  const expectUntouched = () => {
    expect(ctx.prisma.webhookEvent.upsert).not.toHaveBeenCalled();
    expect(ctx.prisma.webhookEvent.findUnique).not.toHaveBeenCalled();
    expect(ctx.prisma.payment.findUnique).not.toHaveBeenCalled();
    expect(ctx.prisma.subscription.upsert).not.toHaveBeenCalled();
    expect(ctx.eventCount()).toBe(0);
  };

  beforeEach(async () => {
    ctx = await buildWebhookService({ realStripe: true });
  });

  it('assinatura válida dentro da tolerância: aceita', async () => {
    await expect(
      ctx.service.handleStripeWebhook(Buffer.from(payload), signed(payload)),
    ).resolves.toEqual({ received: true, duplicate: false });
  });

  it('header ausente ou vazio: 401 sem ler banco nem gravar WebhookEvent', async () => {
    await expect(ctx.service.handleStripeWebhook(Buffer.from(payload), undefined)).rejects.toThrow(
      UnauthorizedException,
    );
    await expect(ctx.service.handleStripeWebhook(Buffer.from(payload), '')).rejects.toThrow(
      UnauthorizedException,
    );
    expectUntouched();
  });

  it('assinatura feita com outro segredo: 401 sem tocar no banco', async () => {
    const forged = signed(payload, undefined, 'whsec_outro_segredo');

    await expect(ctx.service.handleStripeWebhook(Buffer.from(payload), forged)).rejects.toThrow(
      UnauthorizedException,
    );
    expectUntouched();
  });

  it('corpo adulterado depois de assinado: 401 sem tocar no banco', async () => {
    const header = signed(payload);
    const tampered = payload.replace('cus_1', 'cus_2');

    await expect(ctx.service.handleStripeWebhook(Buffer.from(tampered), header)).rejects.toThrow(
      UnauthorizedException,
    );
    expectUntouched();
  });

  it('timestamp fora da tolerância (replay de evento antigo, mesmo bem assinado): 401 genérico', async () => {
    const old = signed(payload, nowSeconds() - 3600);

    const attempt = ctx.service.handleStripeWebhook(Buffer.from(payload), old);

    await expect(attempt).rejects.toThrow(UnauthorizedException);
    await expect(attempt).rejects.toThrow('Assinatura do webhook da Stripe inválida');
    expectUntouched();
  });

  it('a tolerância vem de STRIPE_WEBHOOK_TOLERANCE_SECONDS: 10 min de atraso passa com 900 s e falha com o padrão', async () => {
    const tenMinutesAgo = signed(payload, nowSeconds() - 600);

    await expect(
      ctx.service.handleStripeWebhook(Buffer.from(payload), tenMinutesAgo),
    ).rejects.toThrow(UnauthorizedException);

    ctx.config.STRIPE_WEBHOOK_TOLERANCE_SECONDS = 900;
    await expect(
      ctx.service.handleStripeWebhook(Buffer.from(payload), tenMinutesAgo),
    ).resolves.toEqual({ received: true, duplicate: false });
  });

  it('um evento de tipo não tratado, bem assinado, responde 200 sem gravar WebhookEvent', async () => {
    await ctx.service.handleStripeWebhook(Buffer.from(payload), signed(payload));

    expect(ctx.eventCount()).toBe(0);
  });

  it('o erro de assinatura nunca vaza o corpo nem dados pessoais', async () => {
    const attempt = ctx.service.handleStripeWebhook(Buffer.from(payload), 't=1,v1=ff');

    await expect(attempt).rejects.not.toThrow(/pessoa@example.com|cus_1/);
  });
});
