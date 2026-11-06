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

  async enqueue(salesPostId: string) {
    await this.queue.add(
      'dispatch',
      { salesPostId },
      {
        // jobId determinístico (#67): BullMQ não duplica um job ativo/esperando
        // com o mesmo jobId, então um segundo enqueue do mesmo post (ex.: o
        // sweeper do #60 reenfileirando, ou qualquer chamador futuro) é um
        // no-op em vez de criar um segundo job em paralelo.
        jobId: `sales-post-dispatch:${salesPostId}`,
        attempts: 3,
        backoff: { type: 'exponential', delay: 5000 },
        removeOnComplete: { count: 50 },
        removeOnFail: { count: 50 },
      },
    );
  }
}
