import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { DataRetentionService } from './data-retention.service';

@Processor('data-retention')
export class DataRetentionProcessor extends WorkerHost {
  private readonly logger = new Logger(DataRetentionProcessor.name);

  constructor(private readonly retention: DataRetentionService) {
    super();
  }

  async process() {
    const result = await this.retention.run();
    this.logger.log(`retenção executada: ${JSON.stringify(result)}`);
    return result;
  }
}
