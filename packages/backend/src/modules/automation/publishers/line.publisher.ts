import { Injectable } from '@nestjs/common';
import {
  httpFailure,
  invalidCredentialFailure,
  networkFailure,
  parseCredential,
  safeFetch,
} from './publisher-errors';
import {
  SocialPublishPayload,
  SocialPublishResult,
  SocialPublisher,
} from './social-publisher.interface';

interface LineCredential {
  channelAccessToken: string;
}

interface LineMessage {
  type: 'text' | 'image';
  text?: string;
  originalContentUrl?: string;
  previewImageUrl?: string;
}

const LABEL = 'LINE';

/**
 * LINE Official Account (popular no Japão, Taiwan, Tailândia, Indonésia):
 * broadcast message manda a mesma mensagem pra todos os seguidores do canal.
 */
@Injectable()
export class LinePublisher implements SocialPublisher {
  async publish(credential: string, payload: SocialPublishPayload): Promise<SocialPublishResult> {
    const cred = parseCredential<LineCredential>(credential);
    if (!cred) {
      return invalidCredentialFailure(LABEL);
    }

    const messages: LineMessage[] = [{ type: 'text', text: payload.message }];
    if (payload.imageUrl) {
      messages.push({
        type: 'image',
        originalContentUrl: payload.imageUrl,
        previewImageUrl: payload.imageUrl,
      });
    }

    const response = await safeFetch('https://api.line.me/v2/bot/message/broadcast', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cred.channelAccessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ messages }),
    });

    if (!response) {
      return networkFailure(LABEL);
    }
    if (!response.ok) {
      return httpFailure(LABEL, response.status);
    }

    return { success: true };
  }
}
