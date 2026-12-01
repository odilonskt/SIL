import { Injectable, Logger } from '@nestjs/common';
import { PlanAccessService } from '../../shared/plan-access/plan-access.service';
import {
  SocialPublishPayload,
  SocialPublishResult,
} from '../../automation/publishers/social-publisher.interface';
import { ContentDecision, contentFingerprint } from '../domain/content-policy';
import { describeGroupProblems, findGroupProblems, sameGroup } from '../domain/group-eligibility';
import { ZapiSendPolicy, brazilClock, isQuietHour } from '../domain/send-policy';
import { ContentGuard, SendThrottle, ZapiGateway } from '../domain/zapi.ports';
import { ZapiCredential, ZapiPublishContext } from '../domain/zapi.types';
import { ZapiPolicyProvider } from '../infrastructure/zapi-policy.provider';
import { ZapiAccessService } from './zapi-access.service';
import {
  blockedResult,
  duplicateGroupResult,
  publishFailureResult,
  spreadLimitResult,
  throttledResult,
} from './zapi-messages';

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Caso de uso "publicar em um grupo". A ordem importa e cada passo recusa sem gastar o seguinte:
 * 1. termo de risco aceito; 2. silêncio noturno; 3. o grupo ainda é de admin e só-admin-fala (lido agora no WhatsApp);
 * 4. conteúdo: o mesmo texto não repete no grupo nem se espalha por muitos grupos (BR-CHAN-018, sem gastar cota);
 * 5. guarda anti-banimento (tetos e intervalo); 6. envio; 7. só então registra o conteúdo (envio falho pode repetir).
 */
@Injectable()
export class ZapiSendService {
  private readonly logger = new Logger(ZapiSendService.name);

  constructor(
    private readonly access: ZapiAccessService,
    private readonly gateway: ZapiGateway,
    private readonly throttle: SendThrottle,
    private readonly contentGuard: ContentGuard,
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
        'aceite do termo de risco ausente; aceite em Conexões > WhatsApp (QR Code)',
      );
    }

    const policy = this.policy.get();
    const now = new Date();
    if (isQuietHour(brazilClock(now).hour, policy)) {
      return throttledResult('QUIET_HOURS');
    }

    const groupBlock = await this.groupBlock(credential);
    if (groupBlock) {
      return groupBlock;
    }

    const fingerprint = contentFingerprint(payload.message);
    const contentBlock = await this.contentBlock(credential, fingerprint, policy, now);
    if (contentBlock) {
      return contentBlock;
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
    if (sent.ok === false) {
      return publishFailureResult(sent.reason, sent.status);
    }
    await this.recordContent(credential, fingerprint, policy);
    return { success: true };
  }

  /** `null` se o conteúdo pode seguir. Redis fora do ar: adia o envio (falha fechado). */
  private async contentBlock(
    credential: ZapiCredential,
    fingerprint: string,
    policy: ZapiSendPolicy,
    now: Date,
  ): Promise<SocialPublishResult | null> {
    let decision: ContentDecision;
    try {
      decision = await this.contentGuard.check(
        credential.channelId,
        credential.groupId,
        fingerprint,
        policy,
        now,
      );
    } catch {
      return throttledResult('GUARD_UNAVAILABLE');
    }
    if (decision.allowed === true) {
      return null;
    }
    return decision.reason === 'DUPLICATE_GROUP'
      ? duplicateGroupResult(policy)
      : spreadLimitResult(policy);
  }

  /** A mensagem já foi enviada: falha ao registrar não vira falha de envio (só reduz a proteção). */
  private async recordContent(
    credential: ZapiCredential,
    fingerprint: string,
    policy: ZapiSendPolicy,
  ): Promise<void> {
    try {
      await this.contentGuard.record(
        credential.channelId,
        credential.groupId,
        fingerprint,
        policy,
        new Date(),
      );
    } catch {
      this.logger.warn('Não foi possível registrar o conteúdo enviado');
    }
  }

  /** `null` se o grupo ainda atende à regra; senão, o motivo (ou a falha de leitura do WhatsApp). */
  private async groupBlock(credential: ZapiCredential): Promise<SocialPublishResult | null> {
    const groups = await this.gateway.listGroups(credential);
    if (groups.ok === false) {
      return publishFailureResult(groups.reason, groups.status);
    }
    const group = groups.data.find((g) => sameGroup(g.id, credential.groupId));
    const problems = group ? findGroupProblems(group) : (['GROUP_NOT_FOUND'] as const);
    if (problems.length === 0) {
      return null;
    }
    const reasons = describeGroupProblems([...problems]).map((problem) => problem.message);
    return blockedResult(`o grupo deixou de atender às condições de envio. ${reasons.join('. ')}`);
  }
}
