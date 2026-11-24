import { IsIn, IsOptional } from 'class-validator';

export const CHANNEL_ANALYTICS_PERIODS = ['weekly', 'monthly'] as const;
export type ChannelAnalyticsPeriod = (typeof CHANNEL_ANALYTICS_PERIODS)[number];

// `period` fora de weekly/monthly responde 400 (ValidationPipe global); ausente = weekly.
export class ChannelAnalyticsQueryDto {
  @IsOptional()
  @IsIn(CHANNEL_ANALYTICS_PERIODS)
  period?: ChannelAnalyticsPeriod;
}
