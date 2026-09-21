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
        attempts: 3,
        backoff: { type: 'exponential', delay: 5000 },
        removeOnComplete: { count: 50 },
        removeOnFail: { count: 50 },
      },
    );
  }
}
