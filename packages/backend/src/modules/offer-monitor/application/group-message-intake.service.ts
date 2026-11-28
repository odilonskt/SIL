import { Injectable } from '@nestjs/common';
import { GroupMessage } from '../domain/group-message';
import { MonitorPolicySource, MonitorRepository, IngestLimiter } from '../domain/monitor.ports';
import { extractUrls } from '../domain/offer-identity';
import { AbuseGuardService } from './abuse-guard.service';
import { OfferIntakeService } from './offer-intake.service';

/** Links aproveitados por mensagem: uma mensagem de oferta tem poucos; o resto é ruído. */
const MAX_URLS_PER_MESSAGE = 5;

export type IntakeOutcome = 'PROCESSED' | 'IGNORED';

/**
 * Caso de uso "receber mensagem de grupo". Cada passo recusa sem gastar o seguinte: reduz o texto às URLs → descarta o
 * que não é de grupo-fonte ativo → bloqueio e taxa do usuário → entrada na fila. O texto não passa daqui: só URLs e
 * hash são gravados (BR-MON-008).
 */
@Injectable()
export class GroupMessageIntakeService {
  constructor(
    private readonly monitors: MonitorRepository,
    private readonly limiter: IngestLimiter,
    private readonly abuse: AbuseGuardService,
    private readonly intake: OfferIntakeService,
    private readonly policy: MonitorPolicySource,
  ) {}

  async handle(message: GroupMessage): Promise<IntakeOutcome> {
    const urls = extractUrls(message.text, MAX_URLS_PER_MESSAGE);
    if (urls.length === 0) {
      return 'IGNORED';
    }
    const { userId, groupId, receivedAt } = message;
    const monitors = await this.monitors.findByGroupSource(userId, groupId);
    if (monitors.length === 0 || (await this.abuse.isLockedOut(userId))) {
      return 'IGNORED';
    }
    if (!(await this.limiter.allow(userId, groupId, this.policy.monitor().ingestPerMinute))) {
      return 'IGNORED';
    }
    for (const monitor of monitors) {
      await this.intake.intake(monitor, urls, receivedAt);
    }
    return 'PROCESSED';
  }
}
