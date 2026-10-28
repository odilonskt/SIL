export interface SocialPublishPayload {
  message: string;
  imageUrl?: string;
}

export interface SocialPublishResult {
  success: boolean;
  errorMessage?: string;
  /** true: falha transitória (rede, 429, 5xx) que vale a pena tentar de novo. */
  retryable?: boolean;
}

export interface SocialPublisher {
  publish(credential: string, payload: SocialPublishPayload): Promise<SocialPublishResult>;
}
