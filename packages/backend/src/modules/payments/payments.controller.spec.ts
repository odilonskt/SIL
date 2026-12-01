import { BadRequestException, PayloadTooLargeException } from '@nestjs/common';
import type { Request } from 'express';
import { Test, TestingModule } from '@nestjs/testing';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { PaymentsController } from './payments.controller';
import { PaymentsService } from './payments.service';

const user: AuthenticatedUser = {
  userId: 'user-1',
  email: 'user@example.com',
  role: 'USER',
  name: 'User',
};

describe('PaymentsController', () => {
  let controller: PaymentsController;
  let service: {
    getMySubscription: jest.Mock;
    getMyPaymentHistory: jest.Mock;
    createCheckout: jest.Mock;
    createPublicationPackCheckout: jest.Mock;
    handleStripeWebhook: jest.Mock;
  };
  const req = { ip: '203.0.113.7' } as Request;

  beforeEach(async () => {
    service = {
      getMySubscription: jest.fn(),
      getMyPaymentHistory: jest.fn(),
      createCheckout: jest.fn(),
      createPublicationPackCheckout: jest.fn(),
      handleStripeWebhook: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [PaymentsController],
      providers: [{ provide: PaymentsService, useValue: service }],
    }).compile();

    controller = module.get<PaymentsController>(PaymentsController);
  });

  it('getMySubscription sempre usa o id do usuário autenticado, nunca um id vindo de fora', async () => {
    service.getMySubscription.mockResolvedValue({ subscription: null, payments: [] });

    await controller.getMySubscription(user);

    expect(service.getMySubscription).toHaveBeenCalledWith('user-1');
  });

  it('getMyPaymentHistory sempre usa o id do usuário autenticado', async () => {
    service.getMyPaymentHistory.mockResolvedValue([]);

    await controller.getMyPaymentHistory(user);

    expect(service.getMyPaymentHistory).toHaveBeenCalledWith('user-1');
  });

  it('createPublicationPackCheckout usa o usuário do token, só o offerId do corpo e o IP da requisição', async () => {
    service.createPublicationPackCheckout.mockResolvedValue({
      checkoutUrl: 'https://stripe.example/c',
    });

    await controller.createPublicationPackCheckout(user, { offerId: 'pack_250_12m' }, req);

    expect(service.createPublicationPackCheckout).toHaveBeenCalledWith(
      'user-1',
      'pack_250_12m',
      '203.0.113.7',
    );
  });

  it('createCheckout usa o usuário autenticado e o planId do corpo, nunca um userId do corpo', async () => {
    service.createCheckout.mockResolvedValue({ checkoutUrl: 'https://checkout.stripe.com/x' });

    await controller.createCheckout(user, { planId: 'plan-1' }, req);

    expect(service.createCheckout).toHaveBeenCalledWith(
      'user-1',
      'plan-1',
      undefined,
      '203.0.113.7',
    );
  });

  it('createCheckout repassa o IP resolvido pelo Express (req.ip), nunca X-Forwarded-For cru', async () => {
    service.createCheckout.mockResolvedValue({ checkoutUrl: 'u', transactionId: 't' });
    const forged = {
      ip: '198.51.100.1',
      headers: { 'x-forwarded-for': '1.2.3.4' },
    } as unknown as Request;

    await controller.createCheckout(user, { planId: 'plan-1' }, forged);

    expect(service.createCheckout.mock.calls[0][3]).toBe('198.51.100.1');
  });

  it('createCheckout repassa a currency do DTO para o serviço', async () => {
    service.createCheckout.mockResolvedValue({ checkoutUrl: 'https://checkout.stripe.com/x' });

    await controller.createCheckout(
      user,
      { planId: 'plan-1', provider: 'stripe', currency: 'usd' },
      req,
    );

    expect(service.createCheckout).toHaveBeenCalledWith('user-1', 'plan-1', 'usd', '203.0.113.7');
  });

  it('as rotas do Mercado Pago (webhook e reprocessamento) não existem mais', () => {
    expect(PaymentsController.prototype).not.toHaveProperty('mercadoPagoWebhook');
    expect(PaymentsController.prototype).not.toHaveProperty('reprocessWebhookEvent');
  });

  describe('stripeWebhook', () => {
    it('WHEN falta o header Stripe-Signature THEN recusa com 400, sem chamar o serviço', async () => {
      await expect(controller.stripeWebhook(undefined, Buffer.from('{}'))).rejects.toThrow(
        BadRequestException,
      );
      expect(service.handleStripeWebhook).not.toHaveBeenCalled();
    });

    it('WHEN falta o corpo bruto THEN recusa com 400, sem chamar o serviço', async () => {
      await expect(controller.stripeWebhook('sig', undefined)).rejects.toThrow(BadRequestException);
      expect(service.handleStripeWebhook).not.toHaveBeenCalled();
    });

    it('WHEN o corpo excede o limite da rota THEN recusa com 413 antes de qualquer verificação', async () => {
      const huge = Buffer.alloc(256 * 1024 + 1, 'a');

      await expect(controller.stripeWebhook('sig', huge)).rejects.toThrow(PayloadTooLargeException);
      expect(service.handleStripeWebhook).not.toHaveBeenCalled();
    });

    it('repassa rawBody e assinatura para o serviço quando ambos estão presentes', async () => {
      service.handleStripeWebhook.mockResolvedValue({ received: true, duplicate: false });
      const rawBody = Buffer.from('{"id":"evt_1"}');

      await controller.stripeWebhook('sig-1', rawBody);

      expect(service.handleStripeWebhook).toHaveBeenCalledWith(rawBody, 'sig-1');
    });
  });
});
