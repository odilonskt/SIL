import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, Max, Min } from 'class-validator';
import { FUNNEL_MAX_DAYS, FUNNEL_STEPS, FunnelStep } from '../../domain/sales-funnel';

export class TrackFunnelStepDto {
  @ApiProperty({ enum: FUNNEL_STEPS })
  @IsIn(FUNNEL_STEPS)
  step: FunnelStep;
}

export class FunnelQueryDto {
  @ApiPropertyOptional({ minimum: 1, maximum: FUNNEL_MAX_DAYS, default: 30 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(FUNNEL_MAX_DAYS)
  days?: number;
}
