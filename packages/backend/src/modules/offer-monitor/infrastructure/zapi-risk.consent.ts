import { Injectable } from '@nestjs/common';
import { ZapiAccessService } from '../../zapi/application/zapi-access.service';
import { RiskConsent } from '../domain/monitor.ports';

/** Termo de risco do WhatsApp: o do módulo `zapi`, reaproveitado (uma só fonte de verdade para o aceite). */
@Injectable()
export class ZapiRiskConsent extends RiskConsent {
  constructor(private readonly access: ZapiAccessService) {
    super();
  }

  hasAccepted(userId: string): Promise<boolean> {
    return this.access.hasAcceptedRisks(userId);
  }
}
