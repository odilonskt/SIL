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
 * Reenfileira posts SCHEDULED órfãos (#60): job perdido (Redis limpo, worker morto no meio do envio, falha de enqueue
 * que escapou). Só pega post VENCIDO: sem `scheduledAt` conta a idade desde a criação; com `scheduledAt`, só depois
 * de passado (um post agendado para o futuro nunca é antecipado). Idempotente: o `enqueue` usa jobId determinístico
 * (#67), então post com job ativo, esperando ou agendado não ganha um segundo, e o dispatch só publica alvo que
 * consegue reivindicar (claim por alvo), então reenfileirar nunca publica duas vezes o mesmo alvo.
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

  async onApplicationBootstrap(): Promise<void> {
    // upsertJobScheduler é idempotente por id: subir várias instâncias não duplica o agendamento.
    await this.sweepQueue.upsertJobScheduler(
      SWEEP_SCHEDULER_ID,
      { every: SWEEP_EVERY_MS },
      { name: 'sweep', opts: { removeOnComplete: { count: 10 }, removeOnFail: { count: 10 } } },
    );
  }

  async sweep(): Promise<void> {
    const afterMinutes = this.config.get<number>('SALES_POST_SWEEP_AFTER_MINUTES', 15);
    const cutoff = new Date(Date.now() - afterMinutes * 60_000);

    const stale = await this.prisma.salesPost.findMany({
      where: {
        status: 'SCHEDULED',
        OR: [{ scheduledAt: null, createdAt: { lt: cutoff } }, { scheduledAt: { lt: cutoff } }],
      },
      select: { id: true },
      orderBy: { createdAt: 'asc' },
      take: SWEEP_BATCH_LIMIT,
    });

    let requeued = 0;
    for (const { id } of stale) {
      try {
        await this.dispatchQueue.enqueue(id);
        requeued += 1;
      } catch (error) {
        // Redis instável: o próximo ciclo tenta de novo; não derruba os demais.
        this.logger.warn(
          `sweeper não conseguiu reenfileirar ${id}: ${error instanceof Error ? error.name : 'erro'}`,
        );
      }
    }

    if (requeued > 0) {
      this.logger.log(`sweeper reenfileirou ${requeued} post(s) SCHEDULED órfão(s)`);
    }
  }
}
