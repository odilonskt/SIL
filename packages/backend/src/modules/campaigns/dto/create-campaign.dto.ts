import {
  ArrayMaxSize,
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

/** Teto de canais por campanha: o mesmo do composer (20 alvos por post). */
export const MAX_CAMPAIGN_CHANNELS = 20;

export class CreateCampaignDto {
  @IsString()
  @IsNotEmpty()
  name: string;

  @IsUUID()
  templateId: string;

  /** Canal principal. Pelo menos um entre connectionId, connectionIds e channelListId (#478). */
  @IsOptional()
  @IsUUID()
  connectionId?: string;

  /** Outros canais do próprio usuário (#478). */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_CAMPAIGN_CHANNELS)
  @IsUUID('4', { each: true })
  connectionIds?: string[];

  /** Lista de canais do usuário: cada conexão dela vira um canal da campanha (#478). */
  @IsOptional()
  @IsUUID()
  channelListId?: string;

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

  /** Troca o conjunto de canais (#478): união de connectionIds e dos canais de channelListId. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_CAMPAIGN_CHANNELS)
  @IsUUID('4', { each: true })
  connectionIds?: string[];

  @IsOptional()
  @IsUUID()
  channelListId?: string;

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
