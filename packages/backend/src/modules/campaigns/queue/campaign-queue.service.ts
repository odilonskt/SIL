import { InjectQueue } from '@nestjs/bullmq';
import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { Queue } from 'bullmq';

export interface CampaignRunJobData {
  campaignId: string;
}

const schedulerId = (campaignId: string) => `campaign:${campaignId}`;

@Injectable()
export class CampaignQueueService {
  constructor(
    @InjectQueue('campaign-runs')
    private readonly queue: Queue<CampaignRunJobData>,
  ) {}

  // upsertJobScheduler já é idempotente por id: reativar uma campanha só
  // atualiza o agendamento existente em vez de duplicar.
  async upsertRepeatable(campaignId: string, intervalMinutes: number) {
    await this.queue.upsertJobScheduler(
      schedulerId(campaignId),
      { every: intervalMinutes * 60_000 },
      {
        name: 'run-campaign',
        data: { campaignId },
        opts: {
          attempts: 3,
          backoff: { type: 'exponential', delay: 5000 },
          removeOnComplete: { count: 50 },
          removeOnFail: { count: 50 },
        },
      },
    );
  }

  /** Execução manual única. O id do job vira a chave de idempotência do SalesPost, então é único por clique. */
  async enqueueRunNow(campaignId: string): Promise<string> {
    // BullMQ não aceita ':' em jobId customizado.
    const jobId = `manual-${campaignId}-${randomUUID()}`;
    await this.queue.add(
      'run-campaign',
      { campaignId },
      {
        jobId,
        attempts: 1,
        removeOnComplete: { count: 50 },
        removeOnFail: { count: 50 },
      },
    );
    return jobId;
  }

  async removeRepeatable(campaignId: string) {
    await this.queue.removeJobScheduler(schedulerId(campaignId));
  }
}
