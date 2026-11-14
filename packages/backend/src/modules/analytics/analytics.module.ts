import { Module } from '@nestjs/common';
import { ApiKeysModule } from '../api-keys/api-keys.module';
import { PlanAccessModule } from '../shared/plan-access/plan-access.module';
import { PrismaModule } from '../shared/prisma/prisma.module';
import { AnalyticsController } from './analytics.controller';
import { AnalyticsService } from './analytics.service';
import { ChannelAnalyticsService } from './channel-analytics.service';
import { PublicAnalyticsController } from './public-analytics.controller';

// PlanAccessModule: o `ApiKeyGuard` de `PublicAnalyticsController` depende de `PlanAccessService` (assinatura vencida),
// e um guard usado por `@UseGuards` é instanciado neste módulo.
@Module({
  imports: [PrismaModule, ApiKeysModule, PlanAccessModule],
  controllers: [AnalyticsController, PublicAnalyticsController],
  providers: [AnalyticsService, ChannelAnalyticsService],
  exports: [AnalyticsService],
})
export class AnalyticsModule {}
