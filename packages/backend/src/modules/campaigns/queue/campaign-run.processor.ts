import { OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import { logFailedJob } from '../../shared/queue/failed-job-log';
import { CampaignsService } from '../campaigns.service';
import { CampaignQueueService, CampaignRunJobData } from './campaign-queue.service';

@Processor('campaign-runs')
export class CampaignRunProcessor extends WorkerHost {
  private readonly logger = new Logger(CampaignRunProcessor.name);

  constructor(
    private readonly campaignsService: CampaignsService,
    private readonly campaignQueueService: CampaignQueueService,
  ) {
    super();
  }

  async process(job: Job<CampaignRunJobData>) {
    const { campaignId } = job.data;
    // job.id serve de correlation ID nos logs desta execução agendada.
    const correlationId = job.id;

    const owner = await this.campaignsService.findCampaignOwner(campaignId);
    if (!owner) {
      this.logger.warn(
        `[${correlationId}] campanha ${campaignId} não existe mais — removendo agendamento`,
      );
      await this.campaignQueueService.removeRepeatable(campaignId);
      return;
    }

    this.logger.log(
      `[${correlationId}] executando campanha ${campaignId} (usuário ${owner.userId})`,
    );

    return this.campaignsService.runOnce(owner.userId, campaignId, job.id);
  }

  /** Falha de uma execução (#74): sem isto a falha definitiva só existiria no Redis. Só o nome do erro vai ao log. */
  @OnWorkerEvent('failed')
  onFailed(job: Job<CampaignRunJobData> | undefined, error: Error): void {
    logFailedJob(this.logger, job, error, `execução da campanha ${job?.data.campaignId ?? '?'}`);
  }
}
