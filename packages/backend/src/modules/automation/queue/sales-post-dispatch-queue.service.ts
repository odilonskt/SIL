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
  /**
   * Remove o job de um post cancelado antes do envio. Job ativo (worker rodando) não é removível: o `dispatch`
   * ignora post que não está SCHEDULED, então o resto é inofensivo. Devolve se removeu algo.
   */
  async remove(salesPostId: string): Promise<boolean> {
    const job = await this.queue.getJob(`sales-post-dispatch-${salesPostId}`);
    if (!job) {
      return false;
    }
    if ((await job.getState()) === 'active') {
      return false;
    }
    await job.remove();
    return true;
  }

  async enqueue(salesPostId: string, runAt?: Date) {
    const delay = runAt ? Math.max(0, runAt.getTime() - Date.now()) : 0;
    const jobId = `sales-post-dispatch-${salesPostId}`;

    // Job concluído ou falho com o mesmo jobId continua retido (removeOnComplete/removeOnFail) e faria o BullMQ ignorar
    // este add: sem remover, o sweeper (#60) nunca reenfileiraria um post cujo job já terminou. Job ativo, esperando ou
    // agendado não é tocado: é a dedupe do #67.
    const existing = await this.queue.getJob(jobId);
    if (existing) {
      const state = await existing.getState();
      if (state === 'completed' || state === 'failed') {
        await existing.remove();
      }
    }

    await this.queue.add(
      'dispatch',
      { salesPostId },
      {
        jobId,
        ...(delay > 0 ? { delay } : {}),
        attempts: 3,
        backoff: { type: 'exponential', delay: 5000 },
        removeOnComplete: { count: 50 },
        removeOnFail: { count: 50 },
      },
    );
  }
}
