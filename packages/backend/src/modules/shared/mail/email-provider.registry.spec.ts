import { NotImplementedException } from '@nestjs/common';
import { EmailProvider } from './interfaces/email-provider.interface';
import { EmailProviderRegistry } from './email-provider.registry';

function fakeProvider(name: string): EmailProvider {
  return {
    name,
    send: jest.fn(),
  };
}

describe('EmailProviderRegistry', () => {
  describe('quando um provider está registrado', () => {
    it('WHEN resolve é chamado com o nome de um provider registrado THEN devolve esse provider', () => {
      const smtp = fakeProvider('smtp');
      const registry = new EmailProviderRegistry([smtp]);

      registry.onModuleInit();

      expect(registry.resolve('smtp')).toBe(smtp);
    });
  });

  describe('quando o provider não está registrado', () => {
    it('WHEN resolve é chamado com um nome sem provider registrado THEN lança NotImplementedException', () => {
      const registry = new EmailProviderRegistry([fakeProvider('smtp')]);
      registry.onModuleInit();

      expect(() => registry.resolve('ses')).toThrow(NotImplementedException);
    });
  });

  describe('quando duas implementações declaram o mesmo nome', () => {
    it('WHEN onModuleInit roda com dois providers sob o mesmo name THEN falha a inicialização com um erro claro', () => {
      const first = fakeProvider('smtp');
      const second = fakeProvider('smtp');
      const registry = new EmailProviderRegistry([first, second]);

      expect(() => registry.onModuleInit()).toThrow(/smtp/);
    });
  });
});
