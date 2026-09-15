import { IsEnum, IsUrl } from 'class-validator';
import { Marketplace } from '../../../../generated/prisma/client';

export class PreviewProductDto {
  @IsEnum(Marketplace)
  marketplace: Marketplace;

  @IsUrl()
  productUrl: string;
}
