import { Injectable } from '@nestjs/common';
import { MonitorPolicySource, MonitorRepository, PlanLimitsGateway } from '../domain/monitor.ports';
import { DestinationKind, intervalFloorSeconds } from '../domain/monitor-policy';
import { AbuseGuardService } from './abuse-guard.service';

/**
 * Limites do usuário, para a tela explicar e validar ANTES de salvar. O piso do intervalo é calculado aqui, no
 * servidor, a partir da política de envio: o cliente só o exibe, nunca o calcula.
 */
@Injectable()
export class MonitorLimitsService {
  constructor(
    private readonly policy: MonitorPolicySource,
    private readonly plans: PlanLimitsGateway,
    private readonly monitors: MonitorRepository,
    private readonly abuse: AbuseGuardService,
  ) {}

  floorFor(destination: DestinationKind): number {
    return intervalFloorSeconds(destination, this.policy.send(), this.policy.monitor());
  }

  async getLimits(userId: string) {
    const monitorPolicy = this.policy.monitor();
    const send = this.policy.send();
    const [plan, used, lockedOut] = await Promise.all([
      this.plans.getMonitorLimits(userId),
      this.monitors.countByUser(userId),
      this.abuse.isLockedOut(userId),
    ]);
    return {
      plan: {
        maxMonitors: plan.maxMonitors,
        maxSourcesPerMonitor: plan.maxSources,
        monitorsUsed: used,
      },
      intervalFloorSeconds: {
        whatsapp: this.floorFor('WHATSAPP'),
        other: this.floorFor('OTHER'),
      },
      quietHours: {
        startHour: send.quietStartHour,
        endHour: send.quietEndHour,
        timeZone: 'America/Sao_Paulo',
      },
      queueMax: monitorPolicy.queueMax,
      offerTtlMinutes: monitorPolicy.offerTtlMinutes,
      dedupeHours: monitorPolicy.dedupeHours,
      maxSourceGroups: monitorPolicy.maxSourceGroups,
      maxScanUrls: monitorPolicy.maxScanUrls,
      lockedOut,
    };
  }
}
