import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { Job, Queue } from 'bullmq';
import { MonitorTickService } from '../application/monitor-tick.service';
import { OfferMaintenanceService } from '../application/offer-maintenance.service';
import { PageScanService } from '../application/page-scan.service';

export const OFFER_MONITOR_QUEUE = 'offer-monitor';
const TICK_SCHEDULER_ID = 'offer-monitor-tick';
const PURGE_SCHEDULER_ID = 'offer-monitor-purge';
const TICK_EVERY_MS = 60_000;
const PURGE_EVERY_MS = 24 * 3_600_000;

/** Registra os dois jobs repetíveis. `upsertJobScheduler` é idempotente por id: várias instâncias não duplicam. */
@Injectable()
export class OfferMonitorScheduler implements OnApplicationBootstrap {
  constructor(@InjectQueue(OFFER_MONITOR_QUEUE) private readonly queue: Queue) {}

  async onApplicationBootstrap(): Promise<void> {
    const keep = { removeOnComplete: { count: 10 }, removeOnFail: { count: 20 } };
    await this.queue.upsertJobScheduler(
      TICK_SCHEDULER_ID,
      { every: TICK_EVERY_MS },
      { name: 'tick', opts: keep },
    );
    await this.queue.upsertJobScheduler(
      PURGE_SCHEDULER_ID,
      { every: PURGE_EVERY_MS },
      { name: 'purge', opts: keep },
    );
  }
}

/**
 * Executa os jobs. O `tick` roda os ciclos vencidos e depois as leituras de página vencidas; ambos são idempotentes
 * (o ciclo é reivindicado por trava otimista, a leitura por um portão por site), então reexecução e instâncias
 * concorrentes são seguras. O `purge` aplica a retenção.
 */
@Processor(OFFER_MONITOR_QUEUE)
export class OfferMonitorProcessor extends WorkerHost {
  constructor(
    private readonly tick: MonitorTickService,
    private readonly scan: PageScanService,
    private readonly maintenance: OfferMaintenanceService,
  ) {
    super();
  }

  async process(job: Job): Promise<void> {
    if (job.name === 'purge') {
      await this.maintenance.purgeExpired();
      return;
    }
    await this.tick.runDue();
    await this.scan.scanDue();
  }
}
