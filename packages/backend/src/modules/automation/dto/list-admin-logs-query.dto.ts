import { Transform, TransformFnParams } from 'class-transformer';
import { IsEnum, IsOptional } from 'class-validator';
import { SalesPostStatus, SocialPlatform } from '../../../../generated/prisma/client';

/** Filtro vazio (`?status=`) continua valendo como "sem filtro", como antes; só valor fora do enum vira 400. */
const emptyToUndefined = ({ value }: TransformFnParams): unknown =>
  value === '' ? undefined : value;

/** Filtros de `GET /automation/posts/admin/logs`. Valor fora do enum vira 400 (antes virava erro do Prisma e 500). */
export class ListAdminLogsQueryDto {
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsEnum(SocialPlatform)
  platform?: SocialPlatform;

  @IsOptional()
  @Transform(emptyToUndefined)
  @IsEnum(SalesPostStatus)
  status?: SalesPostStatus;
}
