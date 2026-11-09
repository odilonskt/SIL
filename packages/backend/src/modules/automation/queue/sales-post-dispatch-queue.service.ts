import { InjectQueue } from '@nestjs/bullmq';
import { Injectable } from '@nestjs/common';
import { Queue } from 'bullmq';

export interface SalesPostDispatchJobData {
  salesPostId: string;
}

@Injectable()
export class SalesPostDispatchQueueService {
  constructor(
    @InjectQueue('sales-post-dispatch')
    private readonly queue: Queue<SalesPostDispatchJobData>,
  ) {}

  /**
   * `jobId` determinístico: enfileirar duas vezes o mesmo post não duplica o job (retry de rede, clique duplo).
   * `runAt` agenda o envio (delay do BullMQ); o `dispatch` só publica alvos SCHEDULED, então reexecução é segura.
   */
  async enqueue(salesPostId: string, runAt?: Date) {
    const delay = runAt ? Math.max(0, runAt.getTime() - Date.now()) : 0;
    await this.queue.add(
      'dispatch',
      { salesPostId },
      {
        jobId: `sales-post-dispatch-${salesPostId}`,
        ...(delay > 0 ? { delay } : {}),
        attempts: 3,
        backoff: { type: 'exponential', delay: 5000 },
        removeOnComplete: { count: 50 },
        removeOnFail: { count: 50 },
      },
    );
  }
}
