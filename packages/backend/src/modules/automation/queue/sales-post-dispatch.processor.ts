import { OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import { logFailedJob } from '../../shared/queue/failed-job-log';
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

    // attemptsMade conta as tentativas já falhas: esta é a última quando as demais esgotaram.
    const isLastAttempt = job.attemptsMade + 1 >= (job.opts.attempts ?? 1);

    return this.salesPostsService.dispatch(salesPostId, correlationId, isLastAttempt);
  }

  /** Falha de uma tentativa (#74): sem isto a falha definitiva só existiria no Redis. Só o nome do erro vai ao log. */
  @OnWorkerEvent('failed')
  onFailed(job: Job<SalesPostDispatchJobData> | undefined, error: Error): void {
    logFailedJob(this.logger, job, error, `dispatch do sales post ${job?.data.salesPostId ?? '?'}`);
  }
}
