import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { CampaignQueueService } from './campaign-queue.service';

const BATCH_SIZE = 200;

/**
 * Recria no boot o agendamento (repeatable job) de toda campanha ACTIVE que não é MANUAL (#69).
 *
 * O agendamento mora só no Redis: depois de um flush, de uma troca de infraestrutura ou de um Redis que subiu vazio,
 * a campanha continuaria ACTIVE no banco sem nunca mais rodar. `upsertRepeatable` é idempotente (upsertJobScheduler),
 * então várias instâncias subindo juntas ou reinícios repetidos não duplicam nada.
 *
 * Nunca derruba o boot: erro de banco ou de Redis vira só log, e uma campanha com falha não impede as demais.
 */
@Injectable()
export class CampaignSchedulerReconciler implements OnApplicationBootstrap {
  private readonly logger = new Logger(CampaignSchedulerReconciler.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly queue: CampaignQueueService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    try {
      await this.reconcile();
    } catch (error) {
      this.logger.error(
        `Falha ao reconciliar os agendamentos de campanhas: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  async reconcile(): Promise<{ scheduled: number; failed: number }> {
    let scheduled = 0;
    let failed = 0;
    let cursor: string | undefined;

    for (;;) {
      const campaigns = await this.prisma.campaign.findMany({
        where: { status: 'ACTIVE', approvalMode: { not: 'MANUAL' } },
        select: { id: true, intervalMinutes: true },
        orderBy: { id: 'asc' },
        take: BATCH_SIZE,
        ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}),
      });
      if (campaigns.length === 0) break;

      for (const campaign of campaigns) {
        try {
          await this.queue.upsertRepeatable(campaign.id, campaign.intervalMinutes);
          scheduled += 1;
        } catch (error) {
          failed += 1;
          this.logger.warn(
            `campanha ${campaign.id}: não foi possível recriar o agendamento: ${error instanceof Error ? error.message : String(error)}`,
          );
        }
      }

      cursor = campaigns[campaigns.length - 1].id;
      if (campaigns.length < BATCH_SIZE) break;
    }

    if (scheduled > 0 || failed > 0) {
      this.logger.log(
        `Agendamentos de campanhas reconciliados no boot: ${scheduled} recriados, ${failed} com falha`,
      );
    }
    return { scheduled, failed };
  }
}
