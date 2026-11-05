import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Job, UnrecoverableError } from 'bullmq';
import { EmailProviderRegistry } from '../email-provider.registry';
import { hashRecipient } from '../pii/hash-recipient';
import { EmailJobData } from './email-outbound-queue.service';

// RFC 5322 "bom o suficiente" — validação completa de e-mail não é objetivo deste change
// (ver design.md, "Falha permanente vs transitória").
const EMAIL_FORMAT = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const LIST_UNSUBSCRIBE_POST = 'List-Unsubscribe=One-Click';

@Processor('email-outbound')
export class EmailOutboundProcessor extends WorkerHost {
  private readonly logger = new Logger(EmailOutboundProcessor.name);

  constructor(
    private readonly registry: EmailProviderRegistry,
    private readonly config: ConfigService,
  ) {
    super();
  }

  async process(job: Job<EmailJobData>): Promise<void> {
    const { data } = job;
    const recipientHash = hashRecipient(data.to);

    if (!EMAIL_FORMAT.test(data.to)) {
      this.logger.error(
        `[${job.id}] destinatário com formato inválido (type=${data.type}, to=${recipientHash}) — falha permanente, sem retry`,
      );
      throw new UnrecoverableError('Endereço de destinatário mal formado');
    }

    const headers = this.buildHeaders(data);
    const providerName = this.config.get<string>('EMAIL_PROVIDER') || 'smtp';
    const provider = this.registry.resolve(providerName);

    try {
      await provider.send({
        to: data.to,
        subject: data.subject,
        html: data.html,
        text: data.text,
        flow: data.flow,
        headers,
      });
      this.logger.log(`[${job.id}] e-mail enviado (type=${data.type}, to=${recipientHash})`);
    } catch (error) {
      this.logger.error(
        `[${job.id}] falha ao enviar e-mail (type=${data.type}, to=${recipientHash}): ` +
          `${this.sanitizedErrorMessage(error, data.to)}`,
      );
      throw error;
    }
  }

  /**
   * `List-Unsubscribe`/`List-Unsubscribe-Post` só em `marketing` (ver spec,
   * "Cabeçalhos de descadastro só aparecem em e-mail de marketing"). O link real depende da
   * decisão de domínio da issue #161; até lá, cobre só a presença do cabeçalho com um
   * placeholder determinístico, não o conteúdo final.
   */
  private buildHeaders(data: EmailJobData): Record<string, string> {
    const headers = { ...(data.headers ?? {}) };

    if (data.flow === 'marketing') {
      headers['List-Unsubscribe'] =
        headers['List-Unsubscribe'] ?? '<mailto:unsubscribe@example.com>';
      headers['List-Unsubscribe-Post'] = LIST_UNSUBSCRIBE_POST;
    }

    return headers;
  }

  /**
   * Alguns erros de SMTP (ex.: recusa de destinatário) ecoam o endereço completo na mensagem
   * de erro. Nunca confiar que a lib subjacente é PII-safe: qualquer ocorrência literal do
   * destinatário é trocada pelo hash antes de logar.
   */
  private sanitizedErrorMessage(error: unknown, to: string): string {
    const message = error instanceof Error ? error.message : String(error);
    return to ? message.split(to).join(`<${hashRecipient(to)}>`) : message;
  }
}
