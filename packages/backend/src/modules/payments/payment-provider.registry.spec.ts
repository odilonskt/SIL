import { NotFoundException } from '@nestjs/common';
import { PaymentProvider } from './interfaces/payment-provider.interface';
import { PaymentProviderRegistry } from './payment-provider.registry';

function fakeProvider(name: 'mercadopago' | 'stripe'): PaymentProvider {
  return {
    name,
    createCheckout: jest.fn(),
    parseWebhookEvent: jest.fn(),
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

    it('WHEN dois providers com nomes diferentes são registrados THEN cada nome resolve para o seu próprio provider', () => {
      const mercadoPago = fakeProvider('mercadopago');
      const stripe = fakeProvider('stripe');
      const registry = new PaymentProviderRegistry([mercadoPago, stripe]);

      registry.onModuleInit();

      expect(registry.resolve('mercadopago')).toBe(mercadoPago);
      expect(registry.resolve('stripe')).toBe(stripe);
    });
  });

  describe('quando o provedor não está registrado', () => {
    it('WHEN resolve é chamado com um nome sem provider registrado THEN lança um erro explícito, sem cair em um padrão silencioso', () => {
      const registry = new PaymentProviderRegistry([fakeProvider('mercadopago')]);
      registry.onModuleInit();

      expect(() => registry.resolve('stripe')).toThrow(NotFoundException);
    });
  });

  describe('quando duas implementações declaram o mesmo nome', () => {
    it('WHEN onModuleInit roda com dois providers sob o mesmo name THEN falha a inicialização com um erro claro', () => {
      const first = fakeProvider('mercadopago');
      const second = fakeProvider('mercadopago');
      const registry = new PaymentProviderRegistry([first, second]);

      expect(() => registry.onModuleInit()).toThrow(/mercadopago/);
    });
  });
});
