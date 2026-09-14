import { Injectable } from '@nestjs/common';
import {
  SocialPublishPayload,
  SocialPublishResult,
  SocialPublisher,
} from './social-publisher.interface';

interface TelegramCredential {
  botToken: string;
  chatId: string;
}

interface TelegramErrorResponse {
  description?: string;
}

@Injectable()
export class TelegramPublisher implements SocialPublisher {
  async publish(
    credential: string,
    payload: SocialPublishPayload,
  ): Promise<SocialPublishResult> {
    const { botToken, chatId } = JSON.parse(credential) as TelegramCredential;

    const response = await fetch(
      `https://api.telegram.org/bot${botToken}/sendMessage`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: chatId, text: payload.message }),
      },
    );

    if (!response.ok) {
      const body = (await response
        .json()
        .catch(() => ({}))) as TelegramErrorResponse;
      return {
        success: false,
        errorMessage: body.description ?? `Telegram respondeu ${response.status}`,
      };
    }

    return { success: true };
  }
}
