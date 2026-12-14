import { InjectQueue } from '@nestjs/bullmq';
import { Injectable } from '@nestjs/common';
import { Queue } from 'bullmq';
import { CANVAS_EXPORT_ATTEMPTS, CANVAS_EXPORT_QUEUE } from './canvas.constants';

export interface CanvasExportJobData {
  exportId: string;
}

@Injectable()
export class CanvasExportQueueService {
  constructor(
    @InjectQueue(CANVAS_EXPORT_QUEUE) private readonly queue: Queue<CanvasExportJobData>,
  ) {}

  /**
   * `jobId` determinístico: enfileirar o mesmo pedido duas vezes não duplica o job. O job leva só o id do pedido;
   * usuário, arte e imagens saem do banco no processamento (nada vindo do Redis é confiado).
   */
  async enqueue(exportId: string): Promise<void> {
    await this.queue.add(
      'render',
      { exportId },
      {
        jobId: `canvas-export-${exportId}`,
        attempts: CANVAS_EXPORT_ATTEMPTS,
        backoff: { type: 'exponential', delay: 2000 },
        removeOnComplete: { count: 50 },
        removeOnFail: { count: 50 },
      },
    );
  }
}
