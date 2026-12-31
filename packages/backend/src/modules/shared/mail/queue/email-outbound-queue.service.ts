import { InjectQueue } from '@nestjs/bullmq';
import { Injectable } from '@nestjs/common';
import { Queue } from 'bullmq';
import { EmailFlow } from '../interfaces/email-provider.interface';
import { hashRecipient } from '../pii/hash-recipient';

/** Um tipo por método público de `MailService` (ver design.md, "Fila `email-outbound`"). */
export type EmailType =
  | 'auth.new-device-login'
  | 'auth.password-reset'
  | 'auth.email-verification'
  | 'auth.account-exists'
  | 'auth.oauth-link-confirmation'
  | 'auth.password-changed'
  | 'support.ticket-created'
  | 'support.ticket-updated'
  | 'legal.terms-updated'
  | 'status.subscription-confirmation'
  | 'status.subscription-confirmed'
  | 'status.update'
  | 'telegram.link-code'
  | 'billing.payment-approved'
  | 'billing.payment-failed'
  | 'billing.payment-alert'
  | 'billing.plan-changed'
  | 'billing.subscription-expiring'
  | 'billing.subscription-expired'
  | 'billing.subscription-canceled';

export interface EmailJobData {
  type: EmailType;
  flow: EmailFlow;
  /** Só existe em Redis (job data) e dentro do worker; nunca entra em log. */
  to: string;
  subject: string;
  html: string;
  text: string;
  headers?: Record<string, string>;
  /** Usado para compor o jobId; cai no hash do destinatário quando não há (hoje, sempre). */
  userId?: string;
  /** Diferencia o mesmo tipo+usuário em instâncias distintas (token, ticket, incidente...). */
  dedupeKey: string;
}

/** Mesmos números de `SalesPostDispatchQueueService`, mais tentativas por ser mais barato de
 * retentar e mais sensível a perda (ver design.md). */
const ATTEMPTS = 5;
const BACKOFF_DELAY_MS = 10_000;
const RETENTION_COUNT = 200;

@Injectable()
export class EmailOutboundQueueService {
  constructor(
    @InjectQueue('email-outbound')
    private readonly queue: Queue<EmailJobData>,
  ) {}

  async enqueue(data: Omit<EmailJobData, 'to'> & { to: string }): Promise<void> {
    const jobId = EmailOutboundQueueService.buildJobId(data);

    await this.queue.add('send', data, {
      jobId,
      attempts: ATTEMPTS,
      backoff: { type: 'exponential', delay: BACKOFF_DELAY_MS },
      removeOnComplete: { count: RETENTION_COUNT },
      removeOnFail: { count: RETENTION_COUNT },
    });
  }

  /**
   * `<tipo>:<userId-ou-"anon-"+hash-do-destinatário>:<entidade/período>` (ver design.md).
   * Determinístico: o mesmo type/userId/to/dedupeKey sempre produz o mesmo jobId, então o
   * BullMQ recusa um segundo `queue.add` com o mesmo id enquanto o job anterior está
   * waiting/active/delayed.
   *
   * BullMQ só aceita um `jobId` customizado com `:` se ele tiver exatamente 2 ocorrências (3
   * segmentos) — qualquer outra contagem (inclusive 3 ocorrências, 4 segmentos) lança
   * `Error: Custom Id cannot contain :` de forma síncrona dentro de `Queue.add` (ver
   * `node_modules/bullmq/dist/cjs/classes/job.js`, validação de `opts.jobId`). Um `jobId` como
   * `type:anon:<hash>:dedupeKey` (3 ocorrências de `:`) violava essa regra sempre que não
   * havia `userId` — ou seja, em todos os chamadores de hoje — e o `try/catch` de `enqueue`
   * engolia o erro silenciosamente (issue #348). Por isso o segmento "anon" nunca usa `:`
   * internamente (`anon-<hash>`, traço em vez de dois-pontos) e qualquer `:` que viesse de
   * `userId`/`dedupeKey` é normalizado, garantindo sempre exatamente 3 segmentos.
   */
  static buildJobId(data: Pick<EmailJobData, 'type' | 'userId' | 'to' | 'dedupeKey'>): string {
    const owner = data.userId
      ? this.sanitizeSegment(data.userId)
      : `anon-${hashRecipient(data.to)}`;
    return `${data.type}:${owner}:${this.sanitizeSegment(data.dedupeKey)}`;
  }

  /** Nunca deixa um segmento carregar `:` por conta própria — preservaria a colisão com o
   * parser de 3 segmentos do BullMQ mesmo que o restante do jobId esteja correto. */
  private static sanitizeSegment(value: string): string {
    return value.replace(/:/g, '-');
  }
}
