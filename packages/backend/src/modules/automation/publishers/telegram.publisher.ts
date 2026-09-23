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
  async publish(credential: string, payload: SocialPublishPayload): Promise<SocialPublishResult> {
    try {
      const { botToken, chatId } = JSON.parse(credential) as TelegramCredential;

      if (!botToken || !chatId) {
        return {
          success: false,
          errorMessage: 'Credencial de Telegram inválida (botToken ou chatId ausentes)',
        };
      }

      if (payload.imageUrl) {
        return this.publishWithPhoto(botToken, chatId, payload);
      }

      const response = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          text: payload.message,
          parse_mode: 'HTML',
        }),
      });

      if (!response.ok) {
        const body = (await response.json().catch(() => ({}))) as TelegramErrorResponse;
        return {
          success: false,
          errorMessage: body.description ?? `Telegram respondeu ${response.status}`,
        };
      }

      return { success: true };
    } catch (error) {
      return {
        success: false,
        errorMessage: `Erro ao publicar no Telegram: ${error instanceof Error ? error.message : String(error)}`,
      };
    }
  }

  private async publishWithPhoto(
    botToken: string,
    chatId: string,
    payload: SocialPublishPayload,
  ): Promise<SocialPublishResult> {
    try {
      const response = await fetch(`https://api.telegram.org/bot${botToken}/sendPhoto`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          photo: payload.imageUrl,
          caption: payload.message,
          parse_mode: 'HTML',
        }),
      });

      if (!response.ok) {
        const body = (await response.json().catch(() => ({}))) as TelegramErrorResponse;
        return {
          success: false,
          errorMessage: body.description ?? `Telegram respondeu ${response.status}`,
        };
      }

      return { success: true };
    } catch (error) {
      return {
        success: false,
        errorMessage: `Erro ao publicar foto no Telegram: ${error instanceof Error ? error.message : String(error)}`,
      };
    }
  }
}
