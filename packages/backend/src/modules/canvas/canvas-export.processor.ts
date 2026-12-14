import { OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import { logFailedJob } from '../shared/queue/failed-job-log';
import { CanvasExportJobData } from './canvas-export-queue.service';
import { CanvasExportsService } from './canvas-exports.service';
import {
  CANVAS_EXPORT_ATTEMPTS,
  CANVAS_EXPORT_ERROR_CODES,
  CANVAS_EXPORT_QUEUE,
} from './canvas.constants';

// Um desenho por vez por processo: o render é CPU pesada e roda no mesmo processo da API.
@Processor(CANVAS_EXPORT_QUEUE, { concurrency: 1 })
export class CanvasExportProcessor extends WorkerHost {
  private readonly logger = new Logger(CanvasExportProcessor.name);

  constructor(private readonly exports: CanvasExportsService) {
    super();
  }

  async process(job: Job<CanvasExportJobData | undefined>): Promise<void> {
    // Job agendado (sem dados): varredura de PNG vencido. Não passa pelo caminho de pedido.
    if (job.name === 'sweep') {
      await this.exports.sweep();
      return;
    }
    const { exportId } = job.data as CanvasExportJobData;
    try {
      await this.exports.process(exportId);
    } catch (err) {
      // Na última tentativa o pedido vira FAILED (senão ficaria PROCESSING até o timeout de consulta).
      const isLastAttempt = job.attemptsMade + 1 >= (job.opts.attempts ?? CANVAS_EXPORT_ATTEMPTS);
      if (isLastAttempt) await this.exports.fail(exportId, CANVAS_EXPORT_ERROR_CODES.renderFailed);
      throw err;
    }
  }

  @OnWorkerEvent('failed')
  onFailed(job: Job<CanvasExportJobData> | undefined, error: Error): void {
    logFailedJob(this.logger, job, error, `exportação do canvas ${job?.data.exportId ?? '?'}`);
  }
}
