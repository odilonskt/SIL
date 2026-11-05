import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';

@Injectable()
export class MailService implements OnModuleInit {
  private readonly logger = new Logger(MailService.name);
  private transporter: nodemailer.Transporter | null = null;
  private from = 'no-reply@example.com';

  constructor(private readonly config: ConfigService) {}

  onModuleInit() {
    const host = this.config.get<string>('SMTP_HOST');
    this.from = this.config.get<string>('MAIL_FROM') || 'no-reply@example.com';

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

    if (!host) {
      this.logger.warn('SMTP_HOST não configurado — e-mails serão apenas logados, não enviados.');
      return;
    }

    this.transporter = nodemailer.createTransport({
      host,
      port: this.config.get<number>('SMTP_PORT') || 587,
      secure: this.config.get<boolean>('SMTP_SECURE') || false,
      auth: this.config.get<string>('SMTP_USER')
        ? {
            user: this.config.get<string>('SMTP_USER'),
            pass: this.config.get<string>('SMTP_PASSWORD'),
          }
        : undefined,
    });
  }

  async sendMail(to: string, subject: string, html: string): Promise<void> {
    if (!this.transporter) {
      this.logger.log(`[mail não enviado — SMTP não configurado] to=${to} subject="${subject}"`);
      return;
    }

    await this.transporter.sendMail({ from: this.from, to, subject, html });
  }

  async sendPasswordResetEmail(to: string, resetUrl: string): Promise<void> {
    const html = `
      <p>Você solicitou a redefinição da sua senha.</p>
      <p><a href="${resetUrl}" style="word-break:break-all;color:#0b1f10;">Clique aqui para definir uma nova senha</a></p>
      <p>${this.escape(resetUrl)}</p>
      <p>Esse link expira em 30 minutos. Se você não fez essa solicitação, ignore este e-mail.</p>
    `;
    await this.sendMail(to, 'Redefinição de senha', this.layout(html));
  }

  async sendNewDeviceLoginEmail(
    to: string,
    meta: { ip?: string; userAgent?: string },
  ): Promise<void> {
    const html = `
      <p>Detectamos um login na sua conta a partir de um IP ou dispositivo que não reconhecemos.</p>
      <p>IP: ${this.escape(meta.ip ?? 'desconhecido')}</p>
      <p>Dispositivo: ${this.escape(meta.userAgent ?? 'desconhecido')}</p>
      <p>Se foi você, pode ignorar este e-mail. Se não reconhece esse acesso, troque sua senha imediatamente.</p>
    `;
    await this.sendMail(to, 'Novo login detectado na sua conta', this.layout(html));
  }

  async sendPasswordChangedEmail(to: string): Promise<void> {
    const html = `
      <p>A senha da sua conta foi alterada agora.</p>
      <p>Todas as outras sessões ativas foram desconectadas por segurança.</p>
      <p>Se não foi você, entre em contato com o suporte imediatamente e redefina sua senha.</p>
    `;
    await this.sendMail(to, 'Sua senha foi alterada', this.layout(html));
  }

  async sendSupportTicketCreatedEmail(to: string, subject: string): Promise<void> {
    const html = `
      <p>Recebemos seu chamado: <strong>${this.escape(subject)}</strong></p>
      <p>Nossa equipe vai analisar e responder em breve. Você pode acompanhar o status em qualquer momento na página de Ajuda.</p>
    `;
    await this.sendMail(to, 'Chamado recebido', this.layout(html));
  }

  async sendSupportTicketUpdatedEmail(
    to: string,
    subject: string,
    status: string,
    reply?: string,
  ): Promise<void> {
    const html = `
      <p>Seu chamado <strong>${this.escape(subject)}</strong> foi atualizado.</p>
      <p>Status: <strong>${this.escape(status)}</strong></p>
      ${reply ? `<p>Resposta da equipe:</p><p>${this.escape(reply)}</p>` : ''}
    `;
    await this.sendMail(to, 'Atualização no seu chamado', this.layout(html));
  }

  async sendTermsUpdatedEmail(to: string, termsUrl: string): Promise<void> {
    const html = `
      <p>Nossos Termos de Uso foram atualizados.</p>
      <p><a href="${termsUrl}" style="word-break:break-all;color:#0b1f10;">Clique aqui para ler a versão atual</a></p>
      <p>${this.escape(termsUrl)}</p>
    `;
    await this.sendMail(to, 'Atualização nos nossos Termos de Uso', this.layout(html));
  }

  async sendStatusSubscriptionConfirmedEmail(to: string, unsubscribeUrl: string): Promise<void> {
    const html = `
      <p>Você vai receber um e-mail sempre que houver uma atualização no status do serviço.</p>
      <p><a href="${unsubscribeUrl}" style="word-break:break-all;color:#0b1f10;">Cancelar inscrição</a></p>
      <p>${this.escape(unsubscribeUrl)}</p>
    `;
    await this.sendMail(to, 'Inscrição confirmada — status do serviço', this.layout(html));
  }

  async sendStatusSubscriptionConfirmationEmail(to: string, confirmUrl: string): Promise<void> {
    const html = `
      <p>Recebemos um pedido para avisar este endereço sobre atualizações no status do serviço.</p>
      <p><a href="${confirmUrl}">Confirmar inscrição</a></p>
      <p>O link expira em 48 horas. Se você não fez esse pedido, ignore este e-mail: nada será enviado.</p>
    `;
    await this.sendMail(to, 'Confirme sua inscrição — status do serviço', html);
  }

  async sendStatusUpdateEmail(to: string, message: string, unsubscribeUrl: string): Promise<void> {
    const html = `
      <p>${this.escape(message)}</p>
      <p><a href="${unsubscribeUrl}" style="word-break:break-all;color:#0b1f10;">Cancelar inscrição desses avisos</a></p>
      <p>${this.escape(unsubscribeUrl)}</p>
    `;
    await this.sendMail(to, 'Atualização de status do serviço', this.layout(html));
  }

  async sendTelegramLinkCodeEmail(to: string, code: string): Promise<void> {
    const html = `
      <p>Use este código no bot do Telegram pra vincular sua conta:</p>
      <p style="font-size: 24px; font-weight: bold; letter-spacing: 4px;">${this.escape(code)}</p>
      <p>Esse código expira em 10 minutos. Se você não pediu isso, ignore este e-mail.</p>
    `;
    await this.sendMail(to, 'Código para vincular o Telegram', this.layout(html));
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
