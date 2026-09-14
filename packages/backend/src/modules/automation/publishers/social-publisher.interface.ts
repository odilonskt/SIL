export interface SocialPublishPayload {
  message: string;
  imageUrl?: string;
}

export interface SocialPublishResult {
  success: boolean;
  errorMessage?: string;
}

export interface SocialPublisher {
  publish(
    credential: string,
    payload: SocialPublishPayload,
  ): Promise<SocialPublishResult>;
}
