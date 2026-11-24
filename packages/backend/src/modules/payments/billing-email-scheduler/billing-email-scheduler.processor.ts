import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { BillingEmailSchedulerService } from './billing-email-scheduler.service';

@Processor('billing-subscription-expiry')
export class BillingEmailSchedulerProcessor extends WorkerHost {
  private readonly logger = new Logger(BillingEmailSchedulerProcessor.name);

  constructor(private readonly scheduler: BillingEmailSchedulerService) {
    super();
  }

  async process() {
    const result = await this.scheduler.run();
    this.logger.log(`verificação de expiração de assinatura executada: ${JSON.stringify(result)}`);
    return result;
  }
}
