import {
  IsIn,
  IsISO4217CurrencyCode,
  IsOptional,
  IsUUID,
  Matches,
  ValidateIf,
} from 'class-validator';
import { PaymentProviderName } from '../interfaces/payment-provider.interface';

const SUPPORTED_PROVIDERS: PaymentProviderName[] = ['mercadopago', 'stripe'];

export class CreateCheckoutDto {
  @IsUUID()
  planId: string;

  // Default 'mercadopago' para não quebrar chamadas existentes que não enviam o
  // campo (ver design.md). Escolher automaticamente por localização do usuário é
  // decisão de produto fora de escopo — o provider vem sempre explícito aqui.
  @IsOptional()
  @IsIn(SUPPORTED_PROVIDERS)
  provider: PaymentProviderName = 'mercadopago';

  // Obrigatória só quando provider === 'stripe' (currency não foi decidida para o
  // Mercado Pago — issue #100 em aberto — então nunca inferimos um padrão aqui).
  @ValidateIf((dto: CreateCheckoutDto) => dto.provider === 'stripe')
  @Matches(/^[a-z]{3}$/, {
    message: 'currency é obrigatória para provider "stripe" e deve ser ISO 4217 em minúsculas',
  })
  // IsISO4217CurrencyCode uppercase-normaliza antes de checar contra a lista real
  // (ver validator.js isISO4217): aceita o "usd" minúsculo que o Matches acima já exige.
  @IsISO4217CurrencyCode({
    message: 'currency deve ser um código ISO 4217 válido (ex.: usd, eur, brl)',
  })
  currency?: string;
}
