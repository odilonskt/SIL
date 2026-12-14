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

/** Quem é o dono da conexão: só os publishers que aplicam limites por usuário (Z-API) usam. */
export interface SocialPublishContext {
  userId: string;
  connectionId: string;
  /** Coluna da conexão (BR-CHAN-019): só ela autoriza o token do SIL; o JSON da credencial não vale. */
  viaPlatformBot?: boolean;
}

export interface SocialPublisher {
  publish(
    credential: string,
    payload: SocialPublishPayload,
    context?: SocialPublishContext,
  ): Promise<SocialPublishResult>;
}
