import { IsEnum, IsOptional } from 'class-validator';
import { SalesPostStatus, SocialPlatform } from '../../../../generated/prisma/client';

// #74: GET /automation/posts/admin/logs validava platform/status via
// @Query() cru — um valor fora do enum chegava direto ao Prisma e estourava
// um 500 em vez de um 400 claro.
export class AdminLogsQueryDto {
  @IsOptional()
  @IsEnum(SocialPlatform)
  platform?: SocialPlatform;

  @IsOptional()
  @IsEnum(SalesPostStatus)
  status?: SalesPostStatus;
}
