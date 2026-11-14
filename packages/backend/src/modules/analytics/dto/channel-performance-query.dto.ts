import { Type } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';

export const MIN_PERFORMANCE_DAYS = 7;
export const MAX_PERFORMANCE_DAYS = 90;
export const DEFAULT_PERFORMANCE_DAYS = 30;

// `days` fora de 7..90 responde 400 (ValidationPipe global); ausente = 30.
export class ChannelPerformanceQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(MIN_PERFORMANCE_DAYS)
  @Max(MAX_PERFORMANCE_DAYS)
  days?: number;
}
