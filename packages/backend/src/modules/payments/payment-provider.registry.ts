import { Inject, Injectable, NotFoundException, OnModuleInit } from '@nestjs/common';
import { PaymentProvider, PaymentProviderName } from './interfaces/payment-provider.interface';
import { PAYMENT_PROVIDERS } from './payment-provider.tokens';

// Mesmo padrão de MarketplaceProviderRegistry
// (`packages/backend/src/modules/marketplace/marketplace-provider.registry.ts`): registro por
// `name`, conflito e nome ausente falham cedo (boot/resolução), nunca silenciosamente.
@Injectable()
export class PaymentProviderRegistry implements OnModuleInit {
  private readonly byName = new Map<PaymentProviderName, PaymentProvider>();

  constructor(
    @Inject(PAYMENT_PROVIDERS)
    private readonly providers: PaymentProvider[],
  ) {}

  onModuleInit(): void {
    for (const provider of this.providers) {
      const existing = this.byName.get(provider.name);
      if (existing) {
        throw new Error(
          `Provedor de pagamento "${provider.name}" já está registrado por ` +
            `${existing.constructor.name}; ${provider.constructor.name} tentou se registrar ` +
            `pelo mesmo nome.`,
        );
      }
      this.byName.set(provider.name, provider);
    }
  }

  resolve(name: PaymentProviderName): PaymentProvider {
    const provider = this.byName.get(name);

    if (!provider) {
      throw new NotFoundException(`Provedor de pagamento "${name}" não está disponível`);
    }

    return provider;
  }
}
