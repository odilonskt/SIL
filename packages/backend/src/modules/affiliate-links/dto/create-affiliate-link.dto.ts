import { IsEnum, IsOptional, IsUrl, IsUUID } from 'class-validator';
import { Marketplace } from '../../../../generated/prisma/client';

export class CreateAffiliateLinkDto {
  @IsEnum(Marketplace)
  marketplace: Marketplace;

  @IsUrl()
  productUrl: string;

  @IsOptional()
  @IsUUID()
  productId?: string;
}
