import { IsEnum, IsNotEmpty, IsString, MaxLength } from 'class-validator';
import { Marketplace } from '../../../../generated/prisma/client';

export class SetMarketplaceTagDto {
  @IsEnum(Marketplace)
  marketplace: Marketplace;

  @IsString()
  @IsNotEmpty()
  // Cabe o JSON canônico do maior esquema (JD.com ≈ 442 caracteres); o formato real é validado em normalizeCredential.
  @MaxLength(512)
  affiliateTag: string;
}
