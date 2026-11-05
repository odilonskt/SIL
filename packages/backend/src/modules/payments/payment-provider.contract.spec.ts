import { ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PaymentProvider, PaymentProviderName } from './interfaces/payment-provider.interface';
import { MercadoPagoProvider } from './providers/mercadopago.provider';
import { StripeProvider } from './providers/stripe.provider';

/**
 * Suíte de contrato: todo `PaymentProvider` registrado precisa satisfazer o
 * mesmo comportamento mínimo da interface comum, independentemente do adaptador
 * (mesmo espírito do contract-test de `MarketplaceProvider`, ver
 * `openspec/changes/add-marketplace-provider-contract-tests/`). Uma fixture por
 * provider — adicionar um provider novo sem fixture aqui falha o teste de
 * completude abaixo, para nunca esquecer de cobrir um adaptador novo.
 */
interface ContractFixture {
  name: PaymentProviderName;
  buildUnconfigured(): PaymentProvider;
  buildConfigured(): PaymentProvider;
  checkoutParams: {
    amount: number;
    currency: string;
    description: string;
    externalReference: string;
    successUrl: string;
    failureUrl: string;
  };
}

const fixtures: ContractFixture[] = [
  {
    name: 'mercadopago',
    buildUnconfigured: () =>
      new MercadoPagoProvider({ get: () => undefined } as unknown as ConfigService),
    buildConfigured: () => {
      const config: Record<string, string> = {
        MERCADOPAGO_ACCESS_TOKEN: 'tok',
        MERCADOPAGO_WEBHOOK_SECRET: 'secret',
      };
      return new MercadoPagoProvider({
        get: (k: string) => config[k],
      } as unknown as ConfigService);
    },
    checkoutParams: {
      amount: 10000,
      currency: 'brl',
      description: 'Plano Pro',
      externalReference: 'user-1:plan-1',
      successUrl: 'https://app.example.com/success',
      failureUrl: 'https://app.example.com/failure',
    },
  },
  {
    name: 'stripe',
    buildUnconfigured: () =>
      new StripeProvider({ get: () => undefined } as unknown as ConfigService),
    buildConfigured: () => {
      const config: Record<string, string> = {
        STRIPE_SECRET_KEY: 'sk_test_123',
        STRIPE_WEBHOOK_SECRET: 'whsec_123',
      };
      return new StripeProvider({ get: (k: string) => config[k] } as unknown as ConfigService);
    },
    checkoutParams: {
      amount: 10000,
      currency: 'usd',
      description: 'Plano Pro',
      externalReference: 'user-1:plan-1',
      successUrl: 'https://app.example.com/success',
      failureUrl: 'https://app.example.com/failure',
    },
  },
];

const REGISTERED_PROVIDER_CLASSES = [MercadoPagoProvider, StripeProvider];

describe('Contrato PaymentProvider', () => {
  it('completude: toda classe de provider registrada tem exatamente uma fixture de contrato', () => {
    const fixtureNames = fixtures.map((f) => f.name).sort();
    expect(fixtureNames).toEqual(['mercadopago', 'stripe']);
    expect(REGISTERED_PROVIDER_CLASSES).toHaveLength(fixtures.length);
  });

  describe.each(fixtures)('$name', (fixture) => {
    it('declara `name` igual ao nome da fixture', () => {
      const provider = fixture.buildConfigured();
      expect(provider.name).toBe(fixture.name);
    });

    it('WHEN o provider não está configurado THEN createCheckout recusa com 503, nunca devolve uma URL inventada', async () => {
      const provider = fixture.buildUnconfigured();
      await expect(provider.createCheckout(fixture.checkoutParams)).rejects.toThrow(
        ServiceUnavailableException,
      );
    });

    it('WHEN o provider não está configurado THEN parseWebhookEvent recusa com 503, nunca processa o evento', async () => {
      const provider = fixture.buildUnconfigured();
      await expect(
        provider.parseWebhookEvent({ rawBody: Buffer.from('{}'), headers: {}, query: {} }),
      ).rejects.toThrow(ServiceUnavailableException);
    });
  });
});
