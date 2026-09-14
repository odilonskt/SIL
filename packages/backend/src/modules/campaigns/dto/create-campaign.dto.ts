import {
  ArrayNotEmpty,
  IsArray,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsPositive,
  IsString,
  IsUUID,
  Max,
  Min,
} from 'class-validator';

export class CreateCampaignDto {
  @IsString()
  @IsNotEmpty()
  name: string;

  @IsUUID()
  templateId: string;

  @IsUUID()
  connectionId: string;

  @IsInt()
  @Min(5)
  intervalMinutes: number;

  @IsArray()
  @ArrayNotEmpty()
  @IsUUID('4', { each: true })
  productIds: string[];

  @IsOptional()
  @IsPositive()
  minPrice?: number;

  @IsOptional()
  @IsPositive()
  maxPrice?: number;

  @IsOptional()
  @Min(0)
  @Max(100)
  minDiscountPercent?: number;

  @IsOptional()
  @Min(0)
  @Max(5)
  minRating?: number;
}

export class UpdateCampaignDto {
  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsInt()
  @Min(5)
  intervalMinutes?: number;

  @IsOptional()
  @IsPositive()
  minPrice?: number;

  @IsOptional()
  @IsPositive()
  maxPrice?: number;

  @IsOptional()
  @Min(0)
  @Max(100)
  minDiscountPercent?: number;

  @IsOptional()
  @Min(0)
  @Max(5)
  minRating?: number;
}
