import { Injectable } from '@nestjs/common';
import { PlanAccessService } from '../../shared/plan-access/plan-access.service';
import {
  SocialPublishPayload,
  SocialPublishResult,
} from '../../automation/publishers/social-publisher.interface';
import { findGroupProblems, GROUP_PROBLEM_MESSAGES } from '../domain/group-eligibility';
import { brazilClock, isQuietHour } from '../domain/send-policy';
import { SendThrottle, ZapiGateway } from '../domain/zapi.ports';
import { ZapiCredential, ZapiPublishContext } from '../domain/zapi.types';
import { ZapiPolicyProvider } from '../infrastructure/zapi-policy.provider';
import { ZapiAccessService } from './zapi-access.service';
import { blockedResult, publishFailureResult, throttledResult } from './zapi-messages';

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const between = (min: number, max: number) => min + Math.floor(Math.random() * (max - min + 1));

/**
 * Caso de uso "publicar em um grupo". A ordem importa e cada passo recusa sem gastar o seguinte:
 * 1. termo de risco aceito; 2. silêncio noturno; 3. grupo ainda aprovado (bot admin + só admin fala);
 * 4. guarda anti-banimento (tetos e intervalo); 5. envio, com atraso e "digitando" aleatórios da própria Z-API.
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
        'aceite do termo de risco ausente; aceite em Conexões > WhatsApp (Z-API)',
      );
    }

    const policy = this.policy.get();
    const now = new Date();
    if (isQuietHour(brazilClock(now).hour, policy)) {
      return throttledResult('QUIET_HOURS');
    }

    const metadata = await this.gateway.groupMetadata(credential, credential.groupId);
    if (metadata.ok === false) {
      return publishFailureResult(metadata.reason, metadata.status);
    }
    const [problem] = findGroupProblems(metadata.data, credential.botPhone);
    if (problem) {
      return blockedResult(GROUP_PROBLEM_MESSAGES[problem]);
    }

    const reservation = await this.throttle.reserve(
      {
        userId: context.userId,
        instanceId: credential.instanceId,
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
      delayMessageSeconds: between(3, 12),
      delayTypingSeconds: between(2, 6),
    });
    return sent.ok === false ? publishFailureResult(sent.reason, sent.status) : { success: true };
  }
}
