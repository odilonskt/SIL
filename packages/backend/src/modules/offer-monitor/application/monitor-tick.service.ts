import { Injectable, Logger } from '@nestjs/common';
import { applyOutcome } from '../domain/monitor-health';
import { destinationKindOf, isTickDue, publishHold } from '../domain/monitor-policy';
import { Monitor } from '../domain/monitor.types';
import {
  MonitorAudit,
  MonitorPolicySource,
  MonitorRepository,
  OfferRepository,
} from '../domain/monitor.ports';
import { pickNext, planQueue } from '../domain/offer-queue';
import { AbuseGuardService } from './abuse-guard.service';
import { OfferPublishingService } from './offer-publishing.service';

/** Monitores avaliados por rodada do agendador (a cada minuto). */
const ACTIVE_BATCH = 200;
/**
 * Ofertas descartadas por filtro não gastam a vez: o ciclo tenta a próxima, até este teto. Só PUBLICAR (uma por ciclo)
 * consome o intervalo, então o ritmo de envio nunca passa do piso anti-banimento.
 */
const MAX_ATTEMPTS_PER_TICK = 5;

/**
 * Caso de uso "rodar os ciclos vencidos". Cada monitor publica NO MÁXIMO uma oferta por ciclo. O ciclo é reivindicado
 * por trava otimista (`claimTick`), então duas instâncias nunca rodam o mesmo monitor ao mesmo tempo, e o jogo de
 * horário (janela do usuário + silêncio noturno) é decidido antes de gastar qualquer chamada externa.
 */
@Injectable()
export class MonitorTickService {
  private readonly logger = new Logger(MonitorTickService.name);

  constructor(
    private readonly monitors: MonitorRepository,
    private readonly offers: OfferRepository,
    private readonly publishing: OfferPublishingService,
    private readonly abuse: AbuseGuardService,
    private readonly audit: MonitorAudit,
    private readonly policy: MonitorPolicySource,
  ) {}

  async runDue(now: Date = new Date()): Promise<number> {
    let ran = 0;
    for (const monitor of await this.monitors.listActive(ACTIVE_BATCH)) {
      if (!isTickDue(monitor.lastTickAt, monitor.intervalSeconds, now)) {
        continue;
      }
      try {
        if (await this.runOne(monitor, now)) {
          ran += 1;
        }
      } catch (error) {
        // Um monitor com problema não derruba os demais.
        this.logger.error(
          `monitor ${monitor.id}: ciclo falhou: ${error instanceof Error ? error.name : 'erro'}`,
        );
      }
    }
    return ran;
  }

  /** `true` se este processo executou o ciclo. */
  async runOne(monitor: Monitor, now: Date): Promise<boolean> {
    if (await this.abuse.isLockedOut(monitor.userId)) {
      return false;
    }
    const hold = publishHold(
      now,
      { startHour: monitor.windowStartHour, endHour: monitor.windowEndHour },
      destinationKindOf(monitor.destinationPlatform),
      this.policy.send(),
    );
    if (hold !== null || !(await this.monitors.claimTick(monitor.id, monitor.lastTickAt, now))) {
      return false;
    }

    const { queueMax, breakerThreshold } = this.policy.monitor();
    const plan = planQueue(await this.offers.listQueued(monitor.id), now, queueMax);
    await this.offers.discard(plan.expire, 'EXPIRED');
    await this.offers.discard(plan.drop, 'QUEUE_FULL');

    let candidates = plan.keep;
    for (let attempt = 0; attempt < MAX_ATTEMPTS_PER_TICK; attempt += 1) {
      const next = pickNext(candidates);
      if (next === null) {
        break;
      }
      candidates = candidates.filter((offer) => offer.id !== next.id);
      const outcome = await this.publishing.process(monitor, next, now);
      if (outcome === 'DISCARDED') {
        continue;
      }
      if (outcome !== 'HELD') {
        await this.settle(
          monitor,
          outcome === 'PUBLISHED' ? 'SUCCESS' : 'FAILURE',
          breakerThreshold,
        );
      }
      break;
    }
    return true;
  }

  private async settle(monitor: Monitor, outcome: 'SUCCESS' | 'FAILURE', threshold: number) {
    const result = applyOutcome(monitor, outcome, threshold);
    await this.monitors.recordOutcome(monitor.id, result);
    if (result.trip) {
      await this.audit.record('MONITOR_PAUSED_BY_GUARD', monitor.id, monitor.userId);
    }
  }
}
