import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Queue } from 'bullmq';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { SalesPostDispatchQueueService } from './sales-post-dispatch-queue.service';

const SWEEP_SCHEDULER_ID = 'sales-post-sweep';
const SWEEP_EVERY_MS = 5 * 60_000;
const SWEEP_BATCH_LIMIT = 200;

/**
 * Reenfileira posts SCHEDULED órfãos (#60): job perdido (Redis limpo,
 * worker morto no meio, falha de enqueue que escapou). Idempotente: o
 * `enqueue` usa jobId determinístico (#67), então um post que ainda tem job
 * ativo/esperando não ganha um segundo, e o dispatch só age sobre alvos
 * SCHEDULED que ele consegue reivindicar.
 */
@Injectable()
export class SalesPostSweepService implements OnApplicationBootstrap {
  private readonly logger = new Logger(SalesPostSweepService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly dispatchQueue: SalesPostDispatchQueueService,
    @InjectQueue('sales-post-sweep') private readonly sweepQueue: Queue,
    private readonly config: ConfigService,
  ) {}

  async onApplicationBootstrap() {
    // upsertJobScheduler é idempotente por id: subir várias instâncias não duplica.
    await this.sweepQueue.upsertJobScheduler(
      SWEEP_SCHEDULER_ID,
      { every: SWEEP_EVERY_MS },
      {
        name: 'sweep',
        opts: { removeOnComplete: { count: 10 }, removeOnFail: { count: 10 } },
      },
    );
  }

  async sweep(): Promise<void> {
    const afterMinutes = this.config.get<number>('SALES_POST_SWEEP_AFTER_MINUTES', 15);
    const cutoff = new Date(Date.now() - afterMinutes * 60_000);

    const stale = await this.prisma.salesPost.findMany({
      where: { status: 'SCHEDULED', createdAt: { lt: cutoff } },
      select: { id: true },
      orderBy: { createdAt: 'asc' },
      take: SWEEP_BATCH_LIMIT,
    });

    for (const { id } of stale) {
      try {
        await this.dispatchQueue.enqueue(id);
      } catch (error) {
        // Redis instável: o próximo ciclo tenta de novo; não derruba os demais.
        this.logger.warn(
          `sweeper não conseguiu reenfileirar ${id}: ${error instanceof Error ? error.name : 'erro'}`,
        );
      }
    }

    if (stale.length > 0) {
      this.logger.log(`sweeper reenfileirou ${stale.length} post(s) SCHEDULED órfão(s)`);
    }
  }
}
