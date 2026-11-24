import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import { AnalyticsRollupService, DEFAULT_ROLLUP_DAYS } from './analytics-rollup.service';

export const ANALYTICS_ROLLUP_QUEUE = 'analytics-rollup';

/** `run` (agendado, janela curta) e `backfill` (único, janela longa) só diferem em `data.days`. */
@Processor(ANALYTICS_ROLLUP_QUEUE)
export class AnalyticsRollupProcessor extends WorkerHost {
  private readonly logger = new Logger(AnalyticsRollupProcessor.name);

  constructor(private readonly rollup: AnalyticsRollupService) {
    super();
  }

  async process(job: Job<{ days?: number } | undefined>) {
    const result = await this.rollup.rollup(job.data?.days ?? DEFAULT_ROLLUP_DAYS);
    this.logger.log(`rollup de analytics (${job.name}): ${JSON.stringify(result)}`);
    return result;
  }
}
