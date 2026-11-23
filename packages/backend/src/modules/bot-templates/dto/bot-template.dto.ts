import { PartialType } from '@nestjs/mapped-types';
import {
  ArrayNotEmpty,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsPositive,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import {
  CampaignApprovalMode,
  PlanTier,
  SocialPlatform,
} from '../../../../generated/prisma/client';

/** Filtros que o cliente pode mandar na ativação; só apertam o modelo (checado no service). */
export class ActivateBotTemplateDto {
  @IsUUID()
  connectionId: string;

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

export class CreateBotTemplateDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name: string;

  @IsString()
  @MaxLength(1000)
  description: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(4000)
  body: string;

  @IsArray()
  @ArrayNotEmpty()
  @IsUUID('4', { each: true })
  categoryIds: string[];

  @IsArray()
  @ArrayNotEmpty()
  @IsEnum(SocialPlatform, { each: true })
  platforms: SocialPlatform[];

  @IsEnum(PlanTier)
  minTier: PlanTier;

  /** Bot personalizado de um cliente; ausente = catálogo de todos. */
  @IsOptional()
  @IsUUID()
  ownerUserId?: string;

  @IsInt()
  @Min(5)
  intervalMinutes: number;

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

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateBotTemplateDto extends PartialType(CreateBotTemplateDto) {}
