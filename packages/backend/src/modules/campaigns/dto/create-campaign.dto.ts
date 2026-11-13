import {
  ArrayNotEmpty,
  IsArray,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsPositive,
  IsString,
  IsUUID,
  Max,
  Min,
} from 'class-validator';
import { CampaignApprovalMode } from '../../../../generated/prisma/client';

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
  @IsEnum(CampaignApprovalMode)
  approvalMode?: CampaignApprovalMode;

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

  /** Horas sem repetir um produto já publicado por esta campanha (#125). Ausente: o banco usa 24. */
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(720)
  repeatCooldownHours?: number;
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
  @IsEnum(CampaignApprovalMode)
  approvalMode?: CampaignApprovalMode;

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

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(720)
  repeatCooldownHours?: number;
}
