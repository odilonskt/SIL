import { Inject, Injectable, NotImplementedException, OnModuleInit } from '@nestjs/common';
import { EmailProvider } from './interfaces/email-provider.interface';
import { EMAIL_PROVIDERS } from './email-provider.tokens';

/**
 * Mesmo padrão de `MarketplaceProviderRegistry`
 * (`packages/backend/src/modules/marketplace/marketplace-provider.registry.ts`) e de
 * `PaymentProviderRegistry`: registro por `name`, conflito e nome ausente falham cedo
 * (boot/resolução), nunca silenciosamente. É o ponto de extensão para a decisão pendente da
 * issue #161 — um novo `EmailProvider` só precisa se registrar aqui, sem tocar na interface
 * nem no worker.
 */
@Injectable()
export class EmailProviderRegistry implements OnModuleInit {
  private readonly byName = new Map<string, EmailProvider>();

  constructor(
    @Inject(EMAIL_PROVIDERS)
    private readonly providers: EmailProvider[],
  ) {}

  onModuleInit(): void {
    for (const provider of this.providers) {
      const existing = this.byName.get(provider.name);
      if (existing) {
        throw new Error(
          `Provedor de e-mail "${provider.name}" já está registrado por ` +
            `${existing.constructor.name}; ${provider.constructor.name} tentou se registrar ` +
            `pelo mesmo nome.`,
        );
      }
      this.byName.set(provider.name, provider);
    }
  }

  resolve(name: string): EmailProvider {
    const provider = this.byName.get(name);

    if (!provider) {
      throw new NotImplementedException(`Provedor de e-mail "${name}" não está disponível`);
    }

    return provider;
  }
}
