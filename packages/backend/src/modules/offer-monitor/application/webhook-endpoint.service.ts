import { randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { MonitorAudit, WebhookEndpointRepository } from '../domain/monitor.ports';

export interface WebhookSetup {
  /** Caminho a registrar no Omni (junte com a URL pública da API). Não adivinhável. */
  path: string;
  /** Segredo de assinatura. Só aparece na criação e na rotação; depois nunca mais. */
  signingSecret: string;
}

export interface WebhookStatus {
  configured: boolean;
  path: string | null;
  createdAt: Date | null;
}

const WEBHOOK_PATH = '/monitors/webhooks/omni';

/**
 * Endpoint de webhook do Omni de cada usuário. O id vai na URL e o segredo assina cada entrega (HMAC). Criar de novo
 * troca o segredo (rotação): o antigo deixa de valer na hora.
 */
@Injectable()
export class WebhookEndpointService {
  constructor(
    private readonly endpoints: WebhookEndpointRepository,
    private readonly audit: MonitorAudit,
  ) {}

  async getStatus(userId: string): Promise<WebhookStatus> {
    const current = await this.endpoints.findByUser(userId);
    return current
      ? { configured: true, path: `${WEBHOOK_PATH}/${current.id}`, createdAt: current.createdAt }
      : { configured: false, path: null, createdAt: null };
  }

  async createOrRotate(userId: string): Promise<WebhookSetup> {
    const signingSecret = randomBytes(32).toString('hex');
    const { id } = await this.endpoints.upsert(userId, signingSecret);
    await this.audit.record('MONITOR_WEBHOOK_ROTATED', id, userId);
    return { path: `${WEBHOOK_PATH}/${id}`, signingSecret };
  }
}
