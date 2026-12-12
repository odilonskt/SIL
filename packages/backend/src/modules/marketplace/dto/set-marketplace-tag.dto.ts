import { IsEnum, IsNotEmpty, IsString, MaxLength } from 'class-validator';
import { Marketplace } from '../../../../generated/prisma/client';

export class SetMarketplaceTagDto {
  @IsEnum(Marketplace)
  marketplace: Marketplace;

  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  affiliateTag: string;
}
