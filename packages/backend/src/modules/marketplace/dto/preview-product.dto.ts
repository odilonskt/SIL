import { IsEnum, IsOptional, IsUrl, MaxLength } from 'class-validator';
import { Marketplace } from '../../../../generated/prisma/client';

export class PreviewProductDto {
  @IsOptional()
  @IsEnum(Marketplace)
  marketplace?: Marketplace;

  @IsUrl()
  @MaxLength(2048)
  productUrl: string;
}
