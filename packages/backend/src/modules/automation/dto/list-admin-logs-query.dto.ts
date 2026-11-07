import { IsEnum, IsOptional } from 'class-validator';
import { SalesPostStatus, SocialPlatform } from '../../../../generated/prisma/client';

/** Filtros de `GET /automation/posts/admin/logs`. Valor fora do enum vira 400 (antes virava erro do Prisma e 500). */
export class ListAdminLogsQueryDto {
  @IsOptional()
  @IsEnum(SocialPlatform)
  platform?: SocialPlatform;

  @IsOptional()
  @IsEnum(SalesPostStatus)
  status?: SalesPostStatus;
}
