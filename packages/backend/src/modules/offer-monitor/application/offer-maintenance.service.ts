import { Injectable } from '@nestjs/common';
import { MonitorPolicySource, OfferRepository } from '../domain/monitor.ports';

/** Retenção: só URL e hash, mesmo assim por pouco tempo (docs/LGPD_MONITOR.md). */
@Injectable()
export class OfferMaintenanceService {
  constructor(
    private readonly offers: OfferRepository,
    private readonly policy: MonitorPolicySource,
  ) {}

  /** Apaga as ofertas mais velhas que a retenção. Devolve quantas saíram. */
  purgeExpired(now: Date = new Date()): Promise<number> {
    const cutoff = new Date(now.getTime() - this.policy.monitor().offerRetentionDays * 86_400_000);
    return this.offers.deleteOlderThan(cutoff);
  }
}
