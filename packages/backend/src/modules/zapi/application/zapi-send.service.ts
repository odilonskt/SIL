import { Injectable } from '@nestjs/common';
import { PlanAccessService } from '../../shared/plan-access/plan-access.service';
import {
  SocialPublishPayload,
  SocialPublishResult,
} from '../../automation/publishers/social-publisher.interface';
import { brazilClock, isQuietHour } from '../domain/send-policy';
import { SendThrottle, ZapiGateway } from '../domain/zapi.ports';
import { ZapiCredential, ZapiPublishContext } from '../domain/zapi.types';
import { ZapiPolicyProvider } from '../infrastructure/zapi-policy.provider';
import { ZapiAccessService } from './zapi-access.service';
import { blockedResult, publishFailureResult, throttledResult } from './zapi-messages';

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Caso de uso "publicar em um grupo". A ordem importa e cada passo recusa sem gastar o seguinte:
 * 1. termo de risco aceito; 2. silêncio noturno; 3. guarda anti-banimento (tetos e intervalo); 4. envio. A declaração de admin do grupo já é
 * exigida na credencial (`parseZapiCredential`).
 */
@Injectable()
export class ZapiSendService {
  constructor(
    private readonly access: ZapiAccessService,
    private readonly gateway: ZapiGateway,
    private readonly throttle: SendThrottle,
    private readonly policy: ZapiPolicyProvider,
    private readonly planAccess: PlanAccessService,
  ) {}

  async publishToGroup(
    credential: ZapiCredential,
    payload: SocialPublishPayload,
    context: ZapiPublishContext,
  ): Promise<SocialPublishResult> {
    if (!(await this.access.hasAcceptedRisks(context.userId))) {
      return blockedResult(
        'aceite do termo de risco ausente; aceite em Conexões > WhatsApp (Z-API Omni)',
      );
    }

    const policy = this.policy.get();
    const now = new Date();
    if (isQuietHour(brazilClock(now).hour, policy)) {
      return throttledResult('QUIET_HOURS');
    }

    const reservation = await this.throttle.reserve(
      {
        userId: context.userId,
        channelId: credential.channelId,
        planDailyLimit: await this.planAccess.getZapiDailyLimit(context.userId),
      },
      policy,
      now,
    );
    if (reservation.allowed === false) {
      return throttledResult(reservation.reason);
    }
    if (reservation.waitMs > 0) {
      await sleep(reservation.waitMs);
    }

    const sent = await this.gateway.sendToGroup(credential, {
      text: payload.message,
      imageUrl: payload.imageUrl,
    });
    return sent.ok === false ? publishFailureResult(sent.reason, sent.status) : { success: true };
  }
}
