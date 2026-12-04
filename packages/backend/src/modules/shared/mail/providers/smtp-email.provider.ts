import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';
import { randomUUID } from 'crypto';
import {
  EmailMessage,
  EmailProvider,
  EmailSendResult,
} from '../interfaces/email-provider.interface';

// Sem estes limites o nodemailer espera 2 min para conectar, 30 s pela saudação e até 10 min com o socket
// parado: um SMTP travado seguraria um worker da fila por muito tempo. Estourar o prazo vira erro de envio
// e o EmailOutboundProcessor relança, então o BullMQ tenta de novo com backoff.
const SMTP_CONNECTION_TIMEOUT_MS = 10_000;
const SMTP_GREETING_TIMEOUT_MS = 10_000;
const SMTP_SOCKET_TIMEOUT_MS = 30_000;

/**
 * Único `EmailProvider` real hoje: encapsula o `nodemailer` que antes vivia direto em
 * `MailService`. `onModuleInit`/`createTransport` e as duas validações de produção
 * (`SMTP_HOST` ausente, `MAIL_FROM` ausente ou com domínio de exemplo) são movidos linha por
 * linha de `mail.service.ts`, sem alterar nenhum comportamento observável — só o lugar onde o
 * código mora. Quando a decisão pendente da issue #161 escolher um provedor de API, o novo
 * adapter implementa a mesma interface `EmailProvider` e se registra em `EMAIL_PROVIDERS`, sem
 * tocar nesta classe.
 */
@Injectable()
export class SmtpEmailProvider implements EmailProvider, OnModuleInit {
  readonly name = 'smtp' as const;

  private readonly logger = new Logger(SmtpEmailProvider.name);
  private transporter: nodemailer.Transporter | null = null;
  private from = 'no-reply@example.com';
  // Remetente por fluxo (opcional): transacional e marketing podem sair de subdomínios diferentes (docs/EMAIL_DNS.md).
  private fromTransactional?: string;
  private fromMarketing?: string;

  constructor(private readonly config: ConfigService) {}

  onModuleInit() {
    const host = this.config.get<string>('SMTP_HOST');
    this.from = this.config.get<string>('MAIL_FROM') || 'no-reply@example.com';
    this.fromTransactional = this.config.get<string>('MAIL_FROM_TRANSACTIONAL') || undefined;
    this.fromMarketing = this.config.get<string>('MAIL_FROM_MARKETING') || undefined;

    // Opção B (design.md): em produção só registra erro alto, não impede a subida.
    // Para recusar o boot (opção A), troque os logger.error abaixo por throw.
    if (this.config.get<string>('NODE_ENV') === 'production') {
      const impact = 'reset de senha e avisos de segurança não serão enviados.';
      if (!host) {
        this.logger.error(`SMTP_HOST não configurado em produção — ${impact}`);
      }
      // Cobre `x@d`, `Nome <x@d>` e `"Nome" <x@d>`: tira o `>` final e espaços.
      const fromDomain = this.config
        .get<string>('MAIL_FROM')
        ?.split('@')
        .pop()
        ?.replace(/[>\s]+$/, '')
        .toLowerCase();
      if (!fromDomain || fromDomain === 'example.com' || fromDomain.endsWith('.example.com')) {
        this.logger.error(`MAIL_FROM ausente ou com domínio de exemplo em produção — ${impact}`);
      }
    }

    if (this.config.get<string>('NODE_ENV') === 'production') {
      for (const [name, value] of [
        ['MAIL_FROM_TRANSACTIONAL', this.fromTransactional],
        ['MAIL_FROM_MARKETING', this.fromMarketing],
      ] as const) {
        const domain = value
          ?.split('@')
          .pop()
          ?.replace(/[>\s]+$/, '')
          .toLowerCase();
        if (domain && (domain === 'example.com' || domain.endsWith('.example.com'))) {
          this.logger.error(
            `${name} com domínio de exemplo em produção — e-mails desse fluxo não serão entregues.`,
          );
        }
      }
    }

    if (!host) {
      this.logger.warn('SMTP_HOST não configurado — e-mails serão apenas logados, não enviados.');
      return;
    }

    this.transporter = nodemailer.createTransport({
      host,
      port: this.config.get<number>('SMTP_PORT') || 587,
      secure: this.config.get<boolean>('SMTP_SECURE') || false,
      connectionTimeout: SMTP_CONNECTION_TIMEOUT_MS,
      greetingTimeout: SMTP_GREETING_TIMEOUT_MS,
      socketTimeout: SMTP_SOCKET_TIMEOUT_MS,
      auth: this.config.get<string>('SMTP_USER')
        ? {
            user: this.config.get<string>('SMTP_USER'),
            pass: this.config.get<string>('SMTP_PASSWORD'),
          }
        : undefined,
    });
  }

  async send(message: EmailMessage): Promise<EmailSendResult> {
    // Message-ID próprio por envio: não depende de #161, rastreável sem dado pessoal
    // (usa um UUID aleatório, nunca o destinatário/assunto).
    const from = this.fromFor(message.flow);
    const messageId = `<${randomUUID()}@${this.messageIdDomain(from)}>`;

    if (!this.transporter) {
      // "Só loga, não envia": quem loga é o worker (EmailOutboundProcessor), não este
      // provider — ver design.md, "PII-safe logging". Aqui só resolve sem lançar.
      return { providerMessageId: undefined };
    }

    const info = await this.transporter.sendMail({
      from,
      to: message.to,
      subject: message.subject,
      html: message.html,
      text: message.text,
      headers: message.headers,
      messageId,
    });

    return { providerMessageId: (info as { messageId?: string })?.messageId ?? messageId };
  }

  private fromFor(flow: EmailMessage['flow']): string {
    return (flow === 'marketing' ? this.fromMarketing : this.fromTransactional) ?? this.from;
  }

  private messageIdDomain(from: string): string {
    const fromDomain = from
      .split('@')
      .pop()
      ?.replace(/[>\s]+$/, '');
    return fromDomain || 'example.com';
  }
}
