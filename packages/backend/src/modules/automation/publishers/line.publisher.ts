import { Injectable } from '@nestjs/common';
import {
  SocialPublishPayload,
  SocialPublishResult,
  SocialPublisher,
} from './social-publisher.interface';

interface LineCredential {
  channelAccessToken: string;
}

interface LineErrorResponse {
  message?: string;
}

interface LineMessage {
  type: 'text' | 'image';
  text?: string;
  originalContentUrl?: string;
  previewImageUrl?: string;
}

/**
 * LINE Official Account (popular no Japão, Taiwan, Tailândia, Indonésia):
 * broadcast message manda a mesma mensagem pra todos os seguidores do canal.
 */
@Injectable()
export class LinePublisher implements SocialPublisher {
  async publish(credential: string, payload: SocialPublishPayload): Promise<SocialPublishResult> {
    const { channelAccessToken } = JSON.parse(credential) as LineCredential;

    const messages: LineMessage[] = [{ type: 'text', text: payload.message }];
    if (payload.imageUrl) {
      messages.push({
        type: 'image',
        originalContentUrl: payload.imageUrl,
        previewImageUrl: payload.imageUrl,
      });
    }

    const response = await fetch('https://api.line.me/v2/bot/message/broadcast', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${channelAccessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ messages }),
    });

    if (!response.ok) {
      const body = (await response.json().catch(() => ({}))) as LineErrorResponse;
      return {
        success: false,
        errorMessage: body.message ?? `LINE respondeu ${response.status}`,
      };
    }

    return { success: true };
  }
}
