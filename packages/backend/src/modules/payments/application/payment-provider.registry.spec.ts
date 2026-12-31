import { NotFoundException } from '@nestjs/common';
import { PaymentProvider, PaymentProviderName } from '../domain/payment.ports';
import { PaymentProviderRegistry } from './payment-provider.registry';

function fakeProvider(name: PaymentProviderName): PaymentProvider {
  return {
    name,
    createCheckout: jest.fn(),
    parseNotification: jest.fn(),
    findApprovedPayment: jest.fn(),
  };
}

describe('PaymentProviderRegistry', () => {
  describe('quando um provedor está registrado', () => {
    it('WHEN resolve é chamado com o nome de um provedor registrado THEN devolve esse provider', () => {
      const mercadoPago = fakeProvider('mercadopago');
      const registry = new PaymentProviderRegistry([mercadoPago]);

      registry.onModuleInit();

      expect(registry.resolve('mercadopago')).toBe(mercadoPago);
    });
  });

  describe('quando o provedor não está registrado', () => {
    it('WHEN resolve é chamado com um nome sem provider registrado THEN lança um erro explícito, sem cair em um padrão silencioso', () => {
      const registry = new PaymentProviderRegistry([]);
      registry.onModuleInit();

      expect(() => registry.resolve('mercadopago')).toThrow(NotFoundException);
    });
  });

  describe('quando duas implementações declaram o mesmo nome', () => {
    it('WHEN onModuleInit roda com dois providers sob o mesmo name THEN falha a inicialização com um erro claro', () => {
      const registry = new PaymentProviderRegistry([
        fakeProvider('mercadopago'),
        fakeProvider('mercadopago'),
      ]);

      expect(() => registry.onModuleInit()).toThrow(/mercadopago/);
    });
  });
});
