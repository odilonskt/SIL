import { IsEnum, IsNotEmpty, IsString } from 'class-validator';
import { Marketplace } from '../../../../generated/prisma/client';

export class SetMarketplaceTagDto {
  @IsEnum(Marketplace)
  marketplace: Marketplace;

  @IsString()
  @IsNotEmpty()
  affiliateTag: string;
}
