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
  /** Usado para compor o `jobId` (ver `EmailOutboundQueueService.buildJobId`); nenhum dos
   * métodos de cobrança abaixo deixa de ter um `userId` disponível no momento do disparo. */
  userId?: string;
}

export interface PaymentApprovedEmailData {
  to: string;
  userId: string;
  /** `Payment.id` (nunca `data.id`/evento de webhook) — chave de idempotência do recibo. */
  paymentId: string;
  /** Valor "de face", já gravado em `Payment.amount` (nunca o corpo do webhook). */
  amount: number;
  /** Moeda ISO (padrão BRL). */
  currency?: string;
  planName: string;
  billingCycle: 'MONTHLY' | 'YEARLY';
  provider: 'stripe';
  paymentDate: Date;
}

export interface PlanChangedEmailData {
  to: string;
  userId: string;
  paymentId: string;
  oldPlanId: string;
  oldPlanName: string;
  newPlanId: string;
  newPlanName: string;
}

export interface SubscriptionExpiryEmailData {
  to: string;
  userId: string;
  planName: string;
  expiresAt: Date;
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

  private async enqueue({
    type,
    to,
    subject,
    html,
    dedupeKey,
    userId,
  }: EnqueueParams): Promise<boolean> {
    try {
      await this.queueService.enqueue({
        type,
        flow: 'transactional',
        to,
        subject,
        html,
        text: textFromHtml(html),
        dedupeKey,
        userId,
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
      <p style="margin:24px 0;"><a href="${this.escape(resetUrl)}" style="display:inline-block;background:#3df572;color:#0b1f10;padding:12px 24px;border-radius:6px;font-weight:bold;text-decoration:none;word-break:break-all;">Clique aqui para definir uma nova senha</a></p>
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
      <p style="margin:24px 0;"><a href="${this.escape(verifyUrl)}" style="display:inline-block;background:#3df572;color:#0b1f10;padding:12px 24px;border-radius:6px;font-weight:bold;text-decoration:none;word-break:break-all;">Clique aqui para confirmar seu e-mail</a></p>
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

  /** Confirmação do vínculo de um login social (Google) à conta que já usa este e-mail. `confirmUrl` carrega o token de uso único, novo a cada envio. */
  async sendOAuthLinkConfirmationEmail(to: string, confirmUrl: string): Promise<boolean> {
    const html = `
      <p>Alguém entrou com uma conta Google que usa este e-mail e quer vinculá-la à sua conta.</p>
      <p style="margin:24px 0;"><a href="${this.escape(confirmUrl)}" style="display:inline-block;background:#3df572;color:#0b1f10;padding:12px 24px;border-radius:6px;font-weight:bold;text-decoration:none;word-break:break-all;">Confirmar vínculo com o Google</a></p>
      <p>${this.escape(confirmUrl)}</p>
      <p>Esse link expira em 30 minutos. Ao confirmar, a senha antiga da conta é removida e as sessões abertas são encerradas; depois você entra só pelo Google. Se não foi você, ignore este e-mail: nada será vinculado.</p>
    `;
    return this.enqueue({
      type: 'auth.oauth-link-confirmation',
      to,
      subject: 'Confirme o vínculo com o Google',
      html: this.layout(html),
      dedupeKey: hashRecipient(confirmUrl),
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
      <p style="margin:24px 0;"><a href="${this.escape(termsUrl)}" style="display:inline-block;background:#3df572;color:#0b1f10;padding:12px 24px;border-radius:6px;font-weight:bold;text-decoration:none;word-break:break-all;">Clique aqui para ler a versão atual</a></p>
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
      <p><a href="${this.escape(unsubscribeUrl)}" style="word-break:break-all;color:#0b1f10;">Cancelar inscrição</a></p>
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
      <p><a href="${this.escape(unsubscribeUrl)}" style="word-break:break-all;color:#0b1f10;">Cancelar inscrição desses avisos</a></p>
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

  /**
   * Pagamento aprovado, com recibo. `dedupeKey` = `Payment.id` (design.md, tabela de
   * `dedupeKey`): reprocessar a mesma notificação de webhook para o mesmo `Payment` nunca
   * produz um `jobId` novo, então a fila de #164 recusa o segundo enfileiramento.
   */
  async sendPaymentApprovedEmail(data: PaymentApprovedEmailData): Promise<void> {
    const providerLabel = 'cartão de crédito via Stripe';
    const cycleLabel = data.billingCycle === 'YEARLY' ? 'anual' : 'mensal';
    const html = `
      <p>Recebemos seu pagamento. Obrigado!</p>
      <p><strong>Recibo</strong></p>
      <p>Plano: ${this.escape(data.planName)} (${cycleLabel})</p>
      <p>Valor: ${this.formatCurrency(data.amount, data.currency)}</p>
      <p>Data: ${this.formatDate(data.paymentDate)}</p>
      <p>Forma de pagamento: ${this.escape(providerLabel)}</p>
    `;
    await this.enqueue({
      type: 'billing.payment-approved',
      to: data.to,
      userId: data.userId,
      subject: 'Pagamento aprovado — recibo',
      html: this.layout(html),
      dedupeKey: data.paymentId,
    });
  }

  /**
   * Mudança de plano (upgrade/downgrade), distinta de primeira assinatura/renovação —
   * decidido em `PaymentsService` antes do `upsert`, nunca aqui. `dedupeKey` =
   * `<Payment.id>:<planId antigo>:<planId novo>` (design.md).
   */
  async sendPlanChangedEmail(data: PlanChangedEmailData): Promise<void> {
    const html = `
      <p>Seu plano foi alterado.</p>
      <p>Plano anterior: ${this.escape(data.oldPlanName)}</p>
      <p>Novo plano: ${this.escape(data.newPlanName)}</p>
    `;
    await this.enqueue({
      type: 'billing.plan-changed',
      to: data.to,
      userId: data.userId,
      subject: 'Mudança de plano confirmada',
      html: this.layout(html),
      dedupeKey: `${data.paymentId}:${data.oldPlanId}:${data.newPlanId}`,
    });
  }

  /**
   * Avisos de vencimento (job diário de `billing-email-scheduler`), nunca escreve em
   * `Subscription`. `dedupeKey` = data ISO (`YYYY-MM-DD`) de `expiresAt` (design.md):
   * estável durante toda a janela de aviso, muda numa renovação (novo `expiresAt`).
   */
  async sendSubscriptionExpiringEmail(data: SubscriptionExpiryEmailData): Promise<void> {
    const html = `
      <p>Sua assinatura do plano ${this.escape(data.planName)} vence em
      ${this.formatDate(data.expiresAt)}.</p>
      <p>Renove antes do vencimento para não perder o acesso.</p>
    `;
    await this.enqueue({
      type: 'billing.subscription-expiring',
      to: data.to,
      userId: data.userId,
      subject: 'Sua assinatura está prestes a vencer',
      html: this.layout(html),
      dedupeKey: this.isoDate(data.expiresAt),
    });
  }

  /** Mesma lógica de `sendSubscriptionExpiringEmail`, para quando `expiresAt` já passou. */
  async sendSubscriptionExpiredEmail(data: SubscriptionExpiryEmailData): Promise<void> {
    const html = `
      <p>Sua assinatura do plano ${this.escape(data.planName)} venceu em
      ${this.formatDate(data.expiresAt)}.</p>
      <p>Renove para recuperar o acesso aos recursos do seu plano.</p>
    `;
    await this.enqueue({
      type: 'billing.subscription-expired',
      to: data.to,
      userId: data.userId,
      subject: 'Sua assinatura venceu',
      html: this.layout(html),
      dedupeKey: this.isoDate(data.expiresAt),
    });
  }

  private formatCurrency(amount: number, currency = 'BRL'): string {
    return new Intl.NumberFormat('pt-BR', {
      style: 'currency',
      currency: currency.toUpperCase(),
    }).format(amount);
  }

  private formatDate(date: Date): string {
    return new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short' }).format(date);
  }

  private isoDate(date: Date): string {
    return date.toISOString().slice(0, 10);
  }

  // Tabela + estilos inline: e-mail não suporta SVG/<style>. Neon ~ oklch(0.87 0.27 145) fora do gamut sRGB, aproximado em hex.
  private layout(body: string): string {
    return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f6f4;margin:0;padding:24px 0;">
<tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;table-layout:fixed;background:#ffffff;border-radius:8px;overflow:hidden;font-family:Arial,Helvetica,sans-serif;color:#0b1f10;">
<tr><td style="background:#3df572;color:#0b1f10;padding:16px 24px;font-size:24px;font-weight:bold;letter-spacing:4px;">SIL</td></tr>
<tr><td style="padding:24px;font-size:16px;line-height:1.5;color:#0b1f10;word-break:break-word;overflow-wrap:anywhere;">${body}</td></tr>
<tr><td style="padding:16px 24px;font-size:12px;color:#4a5a4e;border-top:1px solid #e3e8e4;">Este é um e-mail automático da SIL. Não responda a esta mensagem.<br>A SIL nunca pede sua senha por e-mail.</td></tr>
</table>
</td></tr>
</table>`;
  }

  private escape(value: string): string {
    return value
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }
}
