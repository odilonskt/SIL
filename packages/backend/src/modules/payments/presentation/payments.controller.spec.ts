import { PayloadTooLargeException } from '@nestjs/common';
import type { Request } from 'express';
import { Test, TestingModule } from '@nestjs/testing';
import { AuthenticatedUser } from '../../auth/interfaces/authenticated-user.interface';
import { PaymentsController } from './payments.controller';
import { PaymentsService } from '../application/payments.service';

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
    handleWebhook: jest.Mock;
  };
  const req = { ip: '203.0.113.7' } as Request;

  beforeEach(async () => {
    service = {
      getMySubscription: jest.fn(),
      getMyPaymentHistory: jest.fn(),
      createCheckout: jest.fn(),
      createPublicationPackCheckout: jest.fn(),
      handleWebhook: jest.fn(),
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
      checkoutUrl: 'https://mercadopago.example/c',
    });

    await controller.createPublicationPackCheckout(user, { offerId: 'pack_250_12m' }, req);

    expect(service.createPublicationPackCheckout).toHaveBeenCalledWith(
      'user-1',
      'pack_250_12m',
      '203.0.113.7',
    );
  });

  it('createCheckout usa o usuário autenticado e o planId do corpo, nunca um userId do corpo', async () => {
    service.createCheckout.mockResolvedValue({ checkoutUrl: 'https://mercadopago.example/x' });

    await controller.createCheckout(user, { planId: 'plan-1' }, req);

    expect(service.createCheckout).toHaveBeenCalledWith('user-1', 'plan-1', '203.0.113.7');
  });

  it('createCheckout repassa o IP resolvido pelo Express (req.ip), nunca X-Forwarded-For cru', async () => {
    service.createCheckout.mockResolvedValue({ checkoutUrl: 'u', transactionId: 't' });
    const forged = {
      ip: '198.51.100.1',
      headers: { 'x-forwarded-for': '1.2.3.4' },
    } as unknown as Request;

    await controller.createCheckout(user, { planId: 'plan-1' }, forged);

    expect(service.createCheckout.mock.calls[0][2]).toBe('198.51.100.1');
  });

  describe('mercadoPagoWebhook', () => {
    const query = { 'data.id': '123', type: 'payment' };
    const headers = { 'x-signature': 'ts=1,v1=a', 'x-request-id': 'r' };

    it('repassa só headers e query ao serviço (o corpo não é usado)', async () => {
      service.handleWebhook.mockResolvedValue({ received: true, duplicate: false });

      await controller.mercadoPagoWebhook(query, headers, Buffer.from('{}'));

      expect(service.handleWebhook).toHaveBeenCalledWith({ headers, query });
    });

    it('corpo acima do limite: 413 antes de qualquer verificação', () => {
      const huge = Buffer.alloc(64 * 1024 + 1, 'a');

      expect(() => controller.mercadoPagoWebhook(query, headers, huge)).toThrow(
        PayloadTooLargeException,
      );
      expect(service.handleWebhook).not.toHaveBeenCalled();
    });
  });
});
