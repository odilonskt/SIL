import { Injectable } from '@nestjs/common';
import { Monitor } from '../domain/monitor.types';
import { MonitorPolicySource, OfferRepository, StoreLinkFilter } from '../domain/monitor.ports';
import { isDuplicateWithin, offerDedupeHash } from '../domain/offer-identity';
import { planQueue } from '../domain/offer-queue';

/**
 * Entrada única de ofertas na fila de um monitor, para qualquer fonte (grupo de WhatsApp, página de listagem):
 * 1. só link candidato (loja suportada ou encurtador); 2. oferta repetida é IGNORADA sem gravar linha;
 * 3. entra na fila; 4. a fila é aparada (vencidas saem, o que passa do teto descarta a mais antiga).
 */
@Injectable()
export class OfferIntakeService {
  constructor(
    private readonly offers: OfferRepository,
    private readonly filter: StoreLinkFilter,
    private readonly policy: MonitorPolicySource,
  ) {}

  /** Quantas ofertas novas entraram na fila. */
  async intake(monitor: Monitor, urls: readonly string[], now: Date): Promise<number> {
    const { dedupeHours, offerTtlMinutes, queueMax } = this.policy.monitor();
    let queuedCount = 0;

    for (const url of urls) {
      if (!this.filter.isCandidate(url)) {
        continue;
      }
      const dedupeHash = offerDedupeHash(url);
      if (dedupeHash === null) {
        continue;
      }
      if (
        isDuplicateWithin(await this.offers.latestSeenAt(monitor.id, dedupeHash), now, dedupeHours)
      ) {
        continue;
      }
      await this.offers.enqueue(monitor.id, {
        dedupeHash,
        url,
        expiresAt: new Date(now.getTime() + offerTtlMinutes * 60_000),
      });
      queuedCount += 1;
      await this.trim(monitor.id, now, queueMax);
    }
    return queuedCount;
  }

  private async trim(monitorId: string, now: Date, queueMax: number): Promise<void> {
    const plan = planQueue(await this.offers.listQueued(monitorId), now, queueMax);
    await this.offers.discard(plan.expire, 'EXPIRED');
    await this.offers.discard(plan.drop, 'QUEUE_FULL');
  }
}
