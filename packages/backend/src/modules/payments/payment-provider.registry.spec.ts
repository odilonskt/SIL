import { NotFoundException } from '@nestjs/common';
import { PaymentProvider, PaymentProviderName } from './interfaces/payment-provider.interface';
import { PaymentProviderRegistry } from './payment-provider.registry';

function fakeProvider(name: PaymentProviderName): PaymentProvider {
  return {
    name,
    createCheckout: jest.fn(),
    parseWebhookEvent: jest.fn(),
  };
}

describe('PaymentProviderRegistry', () => {
  describe('quando um provedor está registrado', () => {
    it('WHEN resolve é chamado com o nome de um provedor registrado THEN devolve esse provider', () => {
      const stripe = fakeProvider('stripe');
      const registry = new PaymentProviderRegistry([stripe]);

      registry.onModuleInit();

      expect(registry.resolve('stripe')).toBe(stripe);
    });
  });

  describe('quando o provedor não está registrado', () => {
    it('WHEN resolve é chamado com um nome sem provider registrado THEN lança um erro explícito, sem cair em um padrão silencioso', () => {
      const registry = new PaymentProviderRegistry([]);
      registry.onModuleInit();

      expect(() => registry.resolve('stripe')).toThrow(NotFoundException);
    });
  });

  describe('quando duas implementações declaram o mesmo nome', () => {
    it('WHEN onModuleInit roda com dois providers sob o mesmo name THEN falha a inicialização com um erro claro', () => {
      const registry = new PaymentProviderRegistry([
        fakeProvider('stripe'),
        fakeProvider('stripe'),
      ]);

      expect(() => registry.onModuleInit()).toThrow(/stripe/);
    });
  });
});
