import {
  IsNotEmpty,
  IsOptional,
  IsPositive,
  IsString,
  IsUUID,
  IsUrl,
  Max,
  MaxLength,
} from 'class-validator';

// Nome e descrição ficam públicos depois de aprovados (#81): sem teto viram abuso de armazenamento e de moderação.
// O nome acompanha o formulário do frontend (150): títulos colados de marketplace costumam ser longos.
const NAME_MAX_LENGTH = 150;
const DESCRIPTION_MAX_LENGTH = 2000;
const IMAGE_URL_MAX_LENGTH = 2048;
const MAX_PRICE = 10_000_000;
const HTTPS_URL = { protocols: ['https'], require_protocol: true };

export class CreateProductDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(NAME_MAX_LENGTH)
  name: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(DESCRIPTION_MAX_LENGTH)
  description: string;

  @IsString()
  @IsUUID()
  categoryId: string;

  @IsOptional()
  @IsPositive()
  @Max(MAX_PRICE)
  price?: number;

  @IsOptional()
  @IsPositive()
  @Max(MAX_PRICE)
  originalPrice?: number;

  @IsOptional()
  @IsUrl(HTTPS_URL)
  @MaxLength(IMAGE_URL_MAX_LENGTH)
  imageUrl?: string;
}

export class UpdateProductDto {
  @IsOptional()
  @IsString()
  @MaxLength(NAME_MAX_LENGTH)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(DESCRIPTION_MAX_LENGTH)
  description?: string;

  @IsOptional()
  @IsString()
  @IsUUID()
  categoryId?: string;

  @IsOptional()
  @IsPositive()
  @Max(MAX_PRICE)
  price?: number;

  @IsOptional()
  @IsPositive()
  @Max(MAX_PRICE)
  originalPrice?: number;

  @IsOptional()
  @IsUrl(HTTPS_URL)
  @MaxLength(IMAGE_URL_MAX_LENGTH)
  imageUrl?: string;
}
