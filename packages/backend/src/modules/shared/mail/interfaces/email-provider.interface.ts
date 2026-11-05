/** Distingue e-mail transacional (sem cabeçalhos de descadastro) de marketing (com eles). */
export type EmailFlow = 'transactional' | 'marketing';

export interface EmailMessage {
  to: string;
  subject: string;
  html: string;
  /** Gerado a partir do `html` (ver `shared/mail/text-from-html.ts`); nunca omitido. */
  text: string;
  flow: EmailFlow;
  /**
   * Cabeçalhos extras já prontos (ex.: `List-Unsubscribe`). O provider só repassa ao
   * transporte; quem decide se um cabeçalho entra ou não é o `EmailOutboundProcessor`,
   * nunca o provider.
   */
  headers?: Record<string, string>;
}

export interface EmailSendResult {
  /**
   * Id de mensagem do provider, se houver (Message-ID do SMTP, id da API de um provedor
   * futuro). Não é dado pessoal — seguro para log.
   */
  providerMessageId?: string;
}

/**
 * Contrato do bounded context de envio de e-mail: um provider só sabe enviar uma mensagem
 * já pronta. Não decide fluxo, idempotência nem nada de regra de negócio — isso é
 * responsabilidade de `EmailOutboundQueueService`/`EmailOutboundProcessor`. Mesma separação
 * que `PaymentProvider` tem em relação a `PaymentsService`.
 */
export interface EmailProvider {
  /** Nome estável usado pelo `EmailProviderRegistry` e pela env `EMAIL_PROVIDER` (ex.: "smtp"). */
  readonly name: string;
  send(message: EmailMessage): Promise<EmailSendResult>;
}
