import { BadRequestException, PayloadTooLargeException } from '@nestjs/common';
import type { Request } from 'express';
import { Test, TestingModule } from '@nestjs/testing';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { RolesGuard } from '../auth/guards/roles.guard';
import { PrismaService } from '../shared/prisma/prisma.service';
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
    handleMercadoPagoWebhook: jest.Mock;
    handleStripeWebhook: jest.Mock;
    reprocessWebhookEvent: jest.Mock;
  };
  const req = { ip: '203.0.113.7' } as Request;

  beforeEach(async () => {
    service = {
      getMySubscription: jest.fn(),
      getMyPaymentHistory: jest.fn(),
      createCheckout: jest.fn(),
      createPublicationPackCheckout: jest.fn(),
      handleMercadoPagoWebhook: jest.fn(),
      handleStripeWebhook: jest.fn(),
      reprocessWebhookEvent: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [PaymentsController],
      providers: [
        { provide: PaymentsService, useValue: service },
        // RolesGuard (rota de reprocessamento) injeta PrismaService; o guard nunca roda nestes testes.
        { provide: PrismaService, useValue: {} },
      ],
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
    service.createCheckout.mockResolvedValue({ checkoutUrl: 'https://mp.example/pref' });

    await controller.createCheckout(user, { planId: 'plan-1', provider: 'mercadopago' }, req);

    expect(service.createCheckout).toHaveBeenCalledWith(
      'user-1',
      'plan-1',
      'mercadopago',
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

    await controller.createCheckout(user, { planId: 'plan-1', provider: 'mercadopago' }, forged);

    expect(service.createCheckout.mock.calls[0][4]).toBe('198.51.100.1');
  });

  describe('reprocessWebhookEvent', () => {
    it('só ADMIN: a rota exige RolesGuard com papel ADMIN', () => {
      const handler = PaymentsController.prototype.reprocessWebhookEvent;
      expect(Reflect.getMetadata('roles', handler)).toEqual(['ADMIN']);
      expect(Reflect.getMetadata('__guards__', handler)).toContain(RolesGuard);
    });

    it('audita com o admin autenticado, nunca um id vindo de fora', async () => {
      service.reprocessWebhookEvent.mockResolvedValue({ reprocessed: true, status: 'PROCESSED' });

      await controller.reprocessWebhookEvent('3f1c2a52-8f3b-4f0e-9d58-0a6b1c2d3e4f', user);

      expect(service.reprocessWebhookEvent).toHaveBeenCalledWith(
        '3f1c2a52-8f3b-4f0e-9d58-0a6b1c2d3e4f',
        'user-1',
      );
    });
  });

  it('createCheckout repassa provider e currency do DTO para o serviço', async () => {
    service.createCheckout.mockResolvedValue({ checkoutUrl: 'https://checkout.stripe.com/x' });

    await controller.createCheckout(
      user,
      { planId: 'plan-1', provider: 'stripe', currency: 'usd' },
      req,
    );

    expect(service.createCheckout).toHaveBeenCalledWith(
      'user-1',
      'plan-1',
      'stripe',
      'usd',
      '203.0.113.7',
    );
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
