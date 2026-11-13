import { Processor, WorkerHost } from '@nestjs/bullmq';
import { SalesPostSweepService } from './sales-post-sweep.service';

@Processor('sales-post-sweep')
export class SalesPostSweepProcessor extends WorkerHost {
  constructor(private readonly sweepService: SalesPostSweepService) {
    super();
  }

  async process(): Promise<void> {
    await this.sweepService.sweep();
  }
}
