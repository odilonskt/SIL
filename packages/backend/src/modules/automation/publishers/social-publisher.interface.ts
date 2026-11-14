export interface SocialPublishPayload {
  message: string;
  imageUrl?: string;
}

export interface SocialPublishResult {
  success: boolean;
  errorMessage?: string;
  /** true: falha transitória (rede, 429, 5xx) que vale a pena tentar de novo. */
  retryable?: boolean;
  /**
   * true: nada foi enviado por API; o texto fica pronto para o dono enviar à mão (envio assistido, #176). Só vale
   * junto com `success: true`, e o `dispatch` grava o destino como ASSISTED, nunca SENT.
   */
  assisted?: true;
}

export interface SocialPublisher {
  publish(credential: string, payload: SocialPublishPayload): Promise<SocialPublishResult>;
}
