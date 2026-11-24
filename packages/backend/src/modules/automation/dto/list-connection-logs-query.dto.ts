import { Transform, TransformFnParams } from 'class-transformer';
import { IsEnum, IsOptional, IsUUID } from 'class-validator';
import { SalesPostStatus, SocialPlatform } from '../../../../generated/prisma/client';

const emptyToUndefined = ({ value }: TransformFnParams): unknown =>
  value === '' ? undefined : value;

/** Filtros de `GET /automation/bots/logs`. Valor fora do formato vira 400. */
export class ListConnectionLogsQueryDto {
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsUUID()
  connectionId?: string;

  @IsOptional()
  @Transform(emptyToUndefined)
  @IsEnum(SocialPlatform)
  platform?: SocialPlatform;

  @IsOptional()
  @Transform(emptyToUndefined)
  @IsEnum(SalesPostStatus)
  status?: SalesPostStatus;
}
