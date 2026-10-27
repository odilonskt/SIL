import { Module } from '@nestjs/common';
import { ApiKeysModule } from '../api-keys/api-keys.module';
import { PrismaModule } from '../shared/prisma/prisma.module';
import { AnalyticsController } from './analytics.controller';
import { AnalyticsService } from './analytics.service';
import { PublicMetricsController } from './public-metrics.controller';

@Module({
  imports: [PrismaModule, ApiKeysModule],
  controllers: [AnalyticsController, PublicMetricsController],
  providers: [AnalyticsService],
  exports: [AnalyticsService],
})
export class AnalyticsModule {}
