import { IsIn, IsOptional, IsUUID } from 'class-validator';

export class CreateCheckoutDto {
  @IsUUID()
  planId: string;

  // Opcionais e de valor único: há só um provedor e uma moeda. Seguem aceitos para quem já os envia.
  @IsOptional()
  @IsIn(['mercadopago'])
  provider?: 'mercadopago';

  @IsOptional()
  @IsIn(['brl'])
  currency?: 'brl';
}
