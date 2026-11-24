import { Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { EmailOutboundQueueService, EmailType } from './queue/email-outbound-queue.service';
import { hashRecipient } from './pii/hash-recipient';
import { textFromHtml } from './text-from-html';

interface EnqueueParams {
  type: EmailType;
  to: string;
  subject: string;
  html: string;
  dedupeKey: string;
}

/**
 * Cada método é "fire-and-forget": nunca lança, mesmo se o enfileiramento falhar (ex.: Redis
 * fora do ar), só loga. Devolve `true` quando o e-mail entrou na fila e `false` quando o
 * enfileiramento falhou (já registrado em log); quem não precisa do resultado ignora o valor,
 * e envios em lote o usam para contar enviados e falhas (`runMailBatch`). O envio em si (SMTP,
 * provider, retry) vive em `EmailOutboundProcessor`/`SmtpEmailProvider`; este serviço só monta
 * o `EmailJobData` (assunto, HTML, texto, `dedupeKey`) e enfileira via `EmailOutboundQueueService`.
 */
@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);

  constructor(private readonly queueService: EmailOutboundQueueService) {}

  private async enqueue({ type, to, subject, html, dedupeKey }: EnqueueParams): Promise<boolean> {
    try {
      await this.queueService.enqueue({
        type,
        flow: 'transactional',
        to,
        subject,
        html,
        text: textFromHtml(html),
        dedupeKey,
      });
      return true;
    } catch (err) {
      // Preserva o contrato "fire-and-forget" de hoje: chamadores sem try/catch
      // (support.service.ts, legal.service.ts, status-subscription.service.ts) não podem
      // quebrar se o Redis estiver indisponível. Nunca loga `to`/`subject`/`html`.
      this.logger.error(
        `Falha ao enfileirar e-mail (type=${type}, to=${hashRecipient(to)}): ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
      return false;
    }
  }

  async sendPasswordResetEmail(to: string, resetUrl: string): Promise<boolean> {
    const html = `
      <p>Você solicitou a redefinição da sua senha.</p>
      <p><a href="${resetUrl}" style="word-break:break-all;color:#0b1f10;">Clique aqui para definir uma nova senha</a></p>
      <p>${this.escape(resetUrl)}</p>
      <p>Esse link expira em 30 minutos. Se você não fez essa solicitação, ignore este e-mail.</p>
    `;
    return this.enqueue({
      type: 'auth.password-reset',
      to,
      subject: 'Redefinição de senha',
      html: this.layout(html),
      // resetUrl carrega o token gerado em auth.service.ts: único por pedido, então pedidos
      // diferentes não colidem; reexecutar o mesmo pedido (mesmo token) usa o mesmo jobId.
      dedupeKey: hashRecipient(resetUrl),
    });
  }

  /** Link de confirmação do cadastro (#76). `verifyUrl` carrega um JWT novo a cada envio, então o dedupe por URL não descarta reenvios. */
  async sendEmailVerificationEmail(to: string, verifyUrl: string): Promise<boolean> {
    const html = `
      <p>Confirme seu e-mail para ativar sua conta.</p>
      <p><a href="${this.escape(verifyUrl)}" style="word-break:break-all;color:#0b1f10;">Clique aqui para confirmar seu e-mail</a></p>
      <p>${this.escape(verifyUrl)}</p>
      <p>Esse link expira em 24 horas. Se você não criou uma conta, ignore este e-mail.</p>
    `;
    return this.enqueue({
      type: 'auth.email-verification',
      to,
      subject: 'Confirme seu e-mail',
      html: this.layout(html),
      dedupeKey: hashRecipient(verifyUrl),
    });
  }

  /**
   * Aviso para quem tenta cadastrar um e-mail que já tem conta: o cadastro responde igual nos dois casos, então é este
   * e-mail (na caixa do dono) que conta a verdade. `nonce` aleatório: dois avisos em dias diferentes não se descartam.
   */
  async sendAccountExistsEmail(to: string, forgotUrl: string): Promise<boolean> {
    const html = `
      <p>Alguém tentou criar uma conta com este e-mail, mas você já tem uma.</p>
      <p>Para entrar, use o login normal. Se esqueceu a senha, <a href="${this.escape(forgotUrl)}" style="word-break:break-all;color:#0b1f10;">redefina por aqui</a>.</p>
      <p>Se não foi você, pode ignorar este e-mail: nada foi alterado.</p>
    `;
    return this.enqueue({
      type: 'auth.account-exists',
      to,
      subject: 'Você já tem uma conta',
      html: this.layout(html),
      dedupeKey: hashRecipient(randomUUID()),
    });
  }

  async sendNewDeviceLoginEmail(
    to: string,
    meta: { ip?: string; userAgent?: string },
  ): Promise<boolean> {
    const html = `
      <p>Detectamos um login na sua conta a partir de um IP ou dispositivo que não reconhecemos.</p>
      <p>IP: ${this.escape(meta.ip ?? 'desconhecido')}</p>
      <p>Dispositivo: ${this.escape(meta.userAgent ?? 'desconhecido')}</p>
      <p>Se foi você, pode ignorar este e-mail. Se não reconhece esse acesso, troque sua senha imediatamente.</p>
    `;
    return this.enqueue({
      type: 'auth.new-device-login',
      to,
      subject: 'Novo login detectado na sua conta',
      html: this.layout(html),
      dedupeKey: hashRecipient(`${meta.ip ?? ''}:${meta.userAgent ?? ''}`),
    });
  }

  async sendPasswordChangedEmail(to: string): Promise<boolean> {
    const html = `
      <p>A senha da sua conta foi alterada agora.</p>
      <p>Todas as outras sessões ativas foram desconectadas por segurança.</p>
      <p>Se não foi você, entre em contato com o suporte imediatamente e redefina sua senha.</p>
    `;
    return this.enqueue({
      type: 'auth.password-changed',
      to,
      subject: 'Sua senha foi alterada',
      html: this.layout(html),
      // Cada troca de senha é um evento novo: uma chave fixa fazia o BullMQ recusar o aviso da segunda
      // troca enquanto o job da primeira ainda estava retido (removeOnComplete guarda os últimos 200).
      dedupeKey: randomUUID(),
    });
  }

  async sendSupportTicketCreatedEmail(to: string, subject: string): Promise<boolean> {
    const html = `
      <p>Recebemos seu chamado: <strong>${this.escape(subject)}</strong></p>
      <p>Nossa equipe vai analisar e responder em breve. Você pode acompanhar o status em qualquer momento na página de Ajuda.</p>
    `;
    return this.enqueue({
      type: 'support.ticket-created',
      to,
      subject: 'Chamado recebido',
      html: this.layout(html),
      // Sem ticketId disponível nesta assinatura (não pode mudar — ver tasks.md); o assunto
      // do chamado é a chave natural mais próxima disponível aqui.
      dedupeKey: hashRecipient(subject),
    });
  }

  async sendSupportTicketUpdatedEmail(
    to: string,
    subject: string,
    status: string,
    reply?: string,
  ): Promise<boolean> {
    const html = `
      <p>Seu chamado <strong>${this.escape(subject)}</strong> foi atualizado.</p>
      <p>Status: <strong>${this.escape(status)}</strong></p>
      ${reply ? `<p>Resposta da equipe:</p><p>${this.escape(reply)}</p>` : ''}
    `;
    return this.enqueue({
      type: 'support.ticket-updated',
      to,
      subject: 'Atualização no seu chamado',
      html: this.layout(html),
      dedupeKey: hashRecipient(`${subject}:${status}:${reply ?? ''}`),
    });
  }

  async sendTermsUpdatedEmail(to: string, termsUrl: string, version: number): Promise<boolean> {
    const html = `
      <p>Nossos Termos de Uso foram atualizados.</p>
      <p><a href="${termsUrl}" style="word-break:break-all;color:#0b1f10;">Clique aqui para ler a versão atual</a></p>
      <p>${this.escape(termsUrl)}</p>
    `;
    return this.enqueue({
      type: 'legal.terms-updated',
      to,
      subject: 'Atualização nos nossos Termos de Uso',
      html: this.layout(html),
      // A versão dos termos é a chave natural: a mesma versão nunca vai duas vezes ao mesmo
      // destinatário, e uma versão nova nunca é descartada por colidir com o job da anterior
      // (o BullMQ recusa um jobId que ainda existe, inclusive concluído e retido). A URL dos
      // termos não serve: é a mesma em toda versão.
      dedupeKey: `terms-v${version}`,
    });
  }

  async sendStatusSubscriptionConfirmedEmail(to: string, unsubscribeUrl: string): Promise<boolean> {
    const html = `
      <p>Você vai receber um e-mail sempre que houver uma atualização no status do serviço.</p>
      <p><a href="${unsubscribeUrl}" style="word-break:break-all;color:#0b1f10;">Cancelar inscrição</a></p>
      <p>${this.escape(unsubscribeUrl)}</p>
    `;
    return this.enqueue({
      type: 'status.subscription-confirmed',
      to,
      subject: 'Inscrição confirmada — status do serviço',
      html: this.layout(html),
      // unsubscribeUrl carrega um token único por assinante: já diferencia por destinatário.
      dedupeKey: hashRecipient(unsubscribeUrl),
    });
  }

  async sendStatusSubscriptionConfirmationEmail(to: string, confirmUrl: string): Promise<boolean> {
    const html = `
      <p>Recebemos um pedido para avisar este endereço sobre atualizações no status do serviço.</p>
      <p><a href="${confirmUrl}">Confirmar inscrição</a></p>
      <p>O link expira em 48 horas. Se você não fez esse pedido, ignore este e-mail: nada será enviado.</p>
    `;
    return this.enqueue({
      type: 'status.subscription-confirmation',
      to,
      subject: 'Confirme sua inscrição — status do serviço',
      html, // sem layout(): preservado igual ao comportamento atual (sem banner/rodapé).
      // confirmUrl carrega um token único por pedido.
      dedupeKey: hashRecipient(confirmUrl),
    });
  }

  async sendStatusUpdateEmail(
    to: string,
    message: string,
    unsubscribeUrl: string,
  ): Promise<boolean> {
    const html = `
      <p>${this.escape(message)}</p>
      <p><a href="${unsubscribeUrl}" style="word-break:break-all;color:#0b1f10;">Cancelar inscrição desses avisos</a></p>
      <p>${this.escape(unsubscribeUrl)}</p>
    `;
    return this.enqueue({
      type: 'status.update',
      to,
      subject: 'Atualização de status do serviço',
      html: this.layout(html),
      // unsubscribeUrl (token por assinante) + message (conteúdo do incidente) juntos
      // diferenciam reexecução do mesmo lote/incidente de um incidente novo.
      dedupeKey: hashRecipient(`${message}:${unsubscribeUrl}`),
    });
  }

  async sendTelegramLinkCodeEmail(to: string, code: string): Promise<boolean> {
    const html = `
      <p>Use este código no bot do Telegram pra vincular sua conta:</p>
      <p style="font-size: 24px; font-weight: bold; letter-spacing: 4px;">${this.escape(code)}</p>
      <p>Esse código expira em 10 minutos. Se você não pediu isso, ignore este e-mail.</p>
    `;
    return this.enqueue({
      type: 'telegram.link-code',
      to,
      subject: 'Código para vincular o Telegram',
      html: this.layout(html),
      dedupeKey: hashRecipient(code),
    });
  }

  // Tabela + estilos inline: e-mail não suporta SVG/<style>. Neon ~ oklch(0.87 0.27 145) fora do gamut sRGB, aproximado em hex.
  private layout(body: string): string {
    return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f6f4;margin:0;padding:24px 0;">
<tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;table-layout:fixed;background:#ffffff;border-radius:8px;overflow:hidden;font-family:Arial,Helvetica,sans-serif;color:#0b1f10;">
<tr><td style="background:#3df572;color:#0b1f10;padding:16px 24px;font-size:24px;font-weight:bold;letter-spacing:4px;">SIL</td></tr>
<tr><td style="padding:24px;font-size:16px;line-height:1.5;color:#0b1f10;word-break:break-word;overflow-wrap:anywhere;">${body}</td></tr>
<tr><td style="padding:16px 24px;font-size:12px;color:#4a5a4e;border-top:1px solid #e3e8e4;">Este é um e-mail automático da SIL. Não responda a esta mensagem.</td></tr>
</table>
</td></tr>
</table>`;
  }

  private escape(value: string): string {
    return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }
}
