import { BadRequestException } from '@nestjs/common';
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
    createCheckout: jest.Mock;
    handleMercadoPagoWebhook: jest.Mock;
  };

  beforeEach(async () => {
    service = {
      getMySubscription: jest.fn(),
      createCheckout: jest.fn(),
      handleMercadoPagoWebhook: jest.fn(),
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

  it('createCheckout usa o usuário autenticado e o planId do corpo, nunca um userId do corpo', async () => {
    service.createCheckout.mockResolvedValue({ checkoutUrl: 'https://mp.example/pref' });

    await controller.createCheckout(user, { planId: 'plan-1' });

    expect(service.createCheckout).toHaveBeenCalledWith('user-1', 'plan-1');
  });

  describe('mercadoPagoWebhook', () => {
    it('rejeita quando falta algum parâmetro obrigatório, sem chamar o serviço', async () => {
      await expect(controller.mercadoPagoWebhook('', 'sig', 'req-1')).rejects.toThrow(
        BadRequestException,
      );
      expect(service.handleMercadoPagoWebhook).not.toHaveBeenCalled();
    });

    it('repassa os três parâmetros pro serviço quando todos estão presentes', async () => {
      service.handleMercadoPagoWebhook.mockResolvedValue({ received: true, duplicate: false });

      await controller.mercadoPagoWebhook('payment-1', 'ts=1,v1=abc', 'req-1');

      expect(service.handleMercadoPagoWebhook).toHaveBeenCalledWith({
        dataId: 'payment-1',
        xSignature: 'ts=1,v1=abc',
        xRequestId: 'req-1',
      });
    });
  });
});
