import { IsEnum, IsOptional, IsUrl, IsUUID, MaxLength } from 'class-validator';
import { Marketplace } from '../../../../generated/prisma/client';

export class CreateAffiliateLinkDto {
  @IsOptional()
  @IsEnum(Marketplace)
  marketplace?: Marketplace;

  @IsUrl()
  @MaxLength(2048)
  productUrl: string;

  @IsOptional()
  @IsUUID()
  productId?: string;
}
