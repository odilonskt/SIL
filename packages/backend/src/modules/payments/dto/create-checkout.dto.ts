import { IsIn, IsISO4217CurrencyCode, IsOptional, IsUUID, Matches } from 'class-validator';
import { PaymentProviderName } from '../interfaces/payment-provider.interface';

// Só a Stripe (o Mercado Pago foi removido, #100). O campo segue aceito para não quebrar quem ainda o envia, mas
// "mercadopago" (ou qualquer outro valor) responde 400.
const SUPPORTED_PROVIDERS: PaymentProviderName[] = ['stripe'];

export class CreateCheckoutDto {
  @IsUUID()
  planId: string;

  @IsOptional()
  @IsIn(SUPPORTED_PROVIDERS)
  provider?: PaymentProviderName;

  // Opcional: sem ela o checkout cobra em BRL (moeda base do catálogo). Precisa estar em
  // STRIPE_ENABLED_CURRENCIES e ter PlanPrice no plano.
  @IsOptional()
  @Matches(/^[a-z]{3}$/, {
    message: 'currency deve ser ISO 4217 em minúsculas',
  })
  // IsISO4217CurrencyCode uppercase-normaliza antes de checar contra a lista real
  // (ver validator.js isISO4217): aceita o "usd" minúsculo que o Matches acima já exige.
  @IsISO4217CurrencyCode({
    message: 'currency deve ser um código ISO 4217 válido (ex.: usd, eur, brl)',
  })
  currency?: string;
}
