import { BullModule, InjectQueue } from '@nestjs/bullmq';
import { Logger, Module, OnModuleInit } from '@nestjs/common';
import { Queue } from 'bullmq';
import { ApiKeysModule } from '../api-keys/api-keys.module';
import { PlanAccessModule } from '../shared/plan-access/plan-access.module';
import { PrismaModule } from '../shared/prisma/prisma.module';
import { PrismaService } from '../shared/prisma/prisma.service';
import { AnalyticsController } from './analytics.controller';
import { ANALYTICS_ROLLUP_QUEUE, AnalyticsRollupProcessor } from './analytics-rollup.processor';
import {
  AnalyticsRollupService,
  BACKFILL_ROLLUP_DAYS,
  DEFAULT_ROLLUP_DAYS,
} from './analytics-rollup.service';
import { AnalyticsService } from './analytics.service';
import { BotAnalyticsService } from './bot-analytics.service';
import { ChannelAnalyticsService } from './channel-analytics.service';
import { ChannelPerformanceService } from './channel-performance.service';
import { PublicAnalyticsController } from './public-analytics.controller';

// A conexão BullMQ (BullModule.forRootAsync) é global e vem do CampaignsModule.
// PlanAccessModule: o `ApiKeyGuard` de `PublicAnalyticsController` depende de `PlanAccessService` (assinatura vencida),
// e um guard usado por `@UseGuards` é instanciado neste módulo.
@Module({
  imports: [
    PrismaModule,
    ApiKeysModule,
    PlanAccessModule,
    BullModule.registerQueue({ name: ANALYTICS_ROLLUP_QUEUE }),
  ],
  controllers: [AnalyticsController, PublicAnalyticsController],
  providers: [
    AnalyticsService,
    ChannelAnalyticsService,
    BotAnalyticsService,
    ChannelPerformanceService,
    AnalyticsRollupService,
    AnalyticsRollupProcessor,
  ],
  exports: [AnalyticsService],
})
export class AnalyticsModule implements OnModuleInit {
  private readonly logger = new Logger(AnalyticsModule.name);

  constructor(
    @InjectQueue(ANALYTICS_ROLLUP_QUEUE) private readonly queue: Queue,
    private readonly prisma: PrismaService,
  ) {}

  // Idempotente por id: reiniciar o app só atualiza o agendador (uma execução por hora, mesmo com várias instâncias).
  async onModuleInit() {
    await this.queue.upsertJobScheduler(
      'analytics-rollup-hourly',
      { every: 60 * 60_000 },
      {
        name: 'run',
        data: { days: DEFAULT_ROLLUP_DAYS },
        opts: { attempts: 3, removeOnComplete: { count: 3 }, removeOnFail: { count: 7 } },
      },
    );

    await this.enqueueBackfillIfEmpty();
  }

  // Backfill único: só com a tabela vazia. O jobId fixo (concluído fica retido) impede repetir a cada reinício.
  // Falhar aqui (ex.: migration ainda não aplicada) não pode derrubar o app: o job horário preenche os últimos dias.
  private async enqueueBackfillIfEmpty() {
    try {
      if ((await this.prisma.affiliateLinkClickDaily.count()) > 0) return;
      await this.queue.add(
        'backfill',
        { days: BACKFILL_ROLLUP_DAYS },
        {
          jobId: 'analytics-rollup-backfill',
          attempts: 3,
          removeOnComplete: { count: 1 },
          removeOnFail: { count: 3 },
        },
      );
    } catch (error) {
      this.logger.warn(`backfill do rollup de analytics não enfileirado: ${String(error)}`);
    }
  }
}
