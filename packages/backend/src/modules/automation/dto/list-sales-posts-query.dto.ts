import { Type } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, IsUUID, Max, Min } from 'class-validator';
import { SalesPostStatus, SocialPlatform } from '../../../../generated/prisma/client';

export const DEFAULT_POSTS_LIMIT = 50;

export class ListSalesPostsQueryDto {
  @IsOptional()
  @IsEnum(SalesPostStatus)
  status?: SalesPostStatus;

  // Histórico de um destino só (ex.: um grupo de WhatsApp). O filtro é por posts do próprio usuário.
  @IsOptional()
  @IsUUID()
  connectionId?: string;

  // Só posts com algum destino nessa plataforma (ex.: histórico do WhatsApp sem Telegram/Discord).
  @IsOptional()
  @IsEnum(SocialPlatform)
  platform?: SocialPlatform;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(DEFAULT_POSTS_LIMIT)
  limit?: number;
}
