import { Injectable } from '@nestjs/common';
import { PlanAccessService } from '../../shared/plan-access/plan-access.service';
import { PlanLimitsGateway } from '../domain/monitor.ports';

/** Planos e conta no monolito: `PlanAccessService`. Numa extração este é o adaptador que vira chamada de rede. */
@Injectable()
export class PlanAccessLimitsGateway extends PlanLimitsGateway {
  constructor(private readonly planAccess: PlanAccessService) {
    super();
  }

  assertUserActive(userId: string): Promise<void> {
    return this.planAccess.assertUserActive(userId);
  }

  getMonitorLimits(userId: string) {
    return this.planAccess.getMonitorLimits(userId);
  }
}
