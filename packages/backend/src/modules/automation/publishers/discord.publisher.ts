import { Injectable } from '@nestjs/common';
import {
  SocialPublishPayload,
  SocialPublishResult,
  SocialPublisher,
} from './social-publisher.interface';

interface DiscordCredential {
  webhookUrl: string;
}

@Injectable()
export class DiscordPublisher implements SocialPublisher {
  async publish(
    credential: string,
    payload: SocialPublishPayload,
  ): Promise<SocialPublishResult> {
    const { webhookUrl } = JSON.parse(credential) as DiscordCredential;

    const response = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        content: payload.message,
        embeds: payload.imageUrl
          ? [{ image: { url: payload.imageUrl } }]
          : undefined,
      }),
    });

    if (!response.ok) {
      return {
        success: false,
        errorMessage: `Discord respondeu ${response.status}`,
      };
    }

    return { success: true };
  }
}
