import { Injectable, UnauthorizedException } from '@nestjs/common';
import {
  DeliveryLedger,
  IngestLimiter,
  MonitorPolicySource,
  MonitorRepository,
  WebhookEndpointRepository,
} from '../domain/monitor.ports';
import { parseOmniGroupMessage, verifyOmniSignature } from '../domain/omni-webhook';
import { AbuseGuardService } from './abuse-guard.service';
import { OfferIntakeService } from './offer-intake.service';

export interface OmniDelivery {
  endpointId: string;
  signatureHeader: string | undefined;
  idempotencyKey: string | undefined;
  /** Corpo literal, byte a byte (a assinatura é calculada sobre ele). */
  rawBody: string;
  /** Mesmo corpo, já interpretado como JSON. */
  payload: unknown;
}

/** Links aproveitados por mensagem: uma mensagem de oferta tem poucos; o resto é ruído. */
const MAX_URLS_PER_MESSAGE = 5;

export type DeliveryOutcome = 'PROCESSED' | 'DUPLICATE' | 'IGNORED';

/**
 * Caso de uso "receber mensagem de grupo do Omni". Ordem que importa (cada passo recusa sem gastar o seguinte):
 * assinatura (401, sem revelar se o endpoint existe) → entrega repetida → reduz o corpo a {grupo, URLs} → descarta o que
 * não é de grupo-fonte → bloqueio e taxa do usuário → entrada na fila. Nada de terceiros (texto, nome, telefone) passa
 * de `parseOmniGroupMessage`.
 */
@Injectable()
export class GroupWebhookService {
  constructor(
    private readonly endpoints: WebhookEndpointRepository,
    private readonly monitors: MonitorRepository,
    private readonly ledger: DeliveryLedger,
    private readonly limiter: IngestLimiter,
    private readonly abuse: AbuseGuardService,
    private readonly intake: OfferIntakeService,
    private readonly policy: MonitorPolicySource,
  ) {}

  async handle(delivery: OmniDelivery, now: Date = new Date()): Promise<DeliveryOutcome> {
    const policy = this.policy.monitor();
    const endpoint = await this.endpoints.findById(delivery.endpointId);
    const authentic =
      endpoint !== null &&
      verifyOmniSignature({
        signatureHeader: delivery.signatureHeader,
        idempotencyKey: delivery.idempotencyKey,
        rawBody: delivery.rawBody,
        secret: endpoint.signingSecret,
        now,
        toleranceSeconds: policy.webhookToleranceSeconds,
      });
    if (!authentic || !delivery.idempotencyKey) {
      throw new UnauthorizedException('Assinatura inválida');
    }

    // Deduplica pela chave de idempotência, que ENTRA na assinatura (o `x-webhook-delivery-id` não entra: quem
    // reenviasse uma entrega capturada trocando só esse cabeçalho escaparia do dedupe). Por endpoint, porque o mesmo
    // evento chega aos webhooks de usuários diferentes com a mesma chave.
    const deliveryKey = `${delivery.endpointId}:${delivery.idempotencyKey}`;
    if (!(await this.ledger.claim(deliveryKey))) {
      return 'DUPLICATE';
    }

    try {
      return await this.process(endpoint.userId, delivery.payload, now);
    } catch (error) {
      await this.ledger.release(deliveryKey);
      throw error;
    }
  }

  private async process(userId: string, payload: unknown, now: Date): Promise<DeliveryOutcome> {
    const policy = this.policy.monitor();
    const message = parseOmniGroupMessage(payload, MAX_URLS_PER_MESSAGE);
    if (message === null) {
      return 'IGNORED';
    }
    const monitors = await this.monitors.findByGroupSource(userId, message.groupId);
    if (monitors.length === 0 || (await this.abuse.isLockedOut(userId))) {
      return 'IGNORED';
    }
    if (!(await this.limiter.allow(userId, message.groupId, policy.ingestPerMinute))) {
      return 'IGNORED';
    }
    for (const monitor of monitors) {
      await this.intake.intake(monitor, message.urls, now);
    }
    return 'PROCESSED';
  }
}
