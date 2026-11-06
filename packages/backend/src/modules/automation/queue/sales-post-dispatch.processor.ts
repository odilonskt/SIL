import { OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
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

    // attemptsMade conta as tentativas já falhas: esta é a última quando as demais esgotaram.
    const isLastAttempt = job.attemptsMade + 1 >= (job.opts.attempts ?? 1);

    return this.salesPostsService.dispatch(salesPostId, correlationId, isLastAttempt);
  }

  /**
   * Falha final depois de esgotar as tentativas (#74). `error` pode trazer
   * uma mensagem de terceiro com segredo embutido (ex.: token de bot num
   * corpo de resposta de erro) — nunca loga `error.message` nem `job.data`
   * além do id. `job` pode vir `undefined` se o job estourou o limite de
   * "stalled" e já foi removido pelo `removeOnFail`.
   */
  @OnWorkerEvent('failed')
  onFailed(job: Job<SalesPostDispatchJobData> | undefined, error: Error) {
    this.logger.error(
      `[${job?.id}] sales post ${job?.data.salesPostId} falhou definitivamente ` +
        `(tentativas: ${job?.attemptsMade}, erro: ${error.name})`,
    );
  }
}
