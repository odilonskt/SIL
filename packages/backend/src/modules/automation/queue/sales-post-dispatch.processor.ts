import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import { SalesPostsService } from '../sales-posts.service';
import { SalesPostDispatchJobData } from './sales-post-dispatch-queue.service';

@Processor('sales-post-dispatch')
export class SalesPostDispatchProcessor extends WorkerHost {
  private readonly logger = new Logger(SalesPostDispatchProcessor.name);

  constructor(private readonly salesPostsService: SalesPostsService) {
    super();
  }

  async process(job: Job<SalesPostDispatchJobData>) {
    const { salesPostId } = job.data;
    // job.id serve de correlation ID nos logs desta publicação.
    const correlationId = job.id;

    this.logger.log(`[${correlationId}] publicando sales post ${salesPostId}`);

    return this.salesPostsService.dispatch(salesPostId, correlationId);
  }
}
