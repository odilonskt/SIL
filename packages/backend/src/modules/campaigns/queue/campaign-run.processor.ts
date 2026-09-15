import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { Job } from 'bullmq';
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
}
