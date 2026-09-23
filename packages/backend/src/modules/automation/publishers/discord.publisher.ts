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
  async publish(credential: string, payload: SocialPublishPayload): Promise<SocialPublishResult> {
    try {
      const { webhookUrl } = JSON.parse(credential) as DiscordCredential;

      if (!webhookUrl) {
        return {
          success: false,
          errorMessage: 'Credencial de Discord inválida (webhookUrl ausente)',
        };
      }

      const embed = {
        description: payload.message,
        color: 0x5865f2,
        ...(payload.imageUrl && { image: { url: payload.imageUrl } }),
        timestamp: new Date().toISOString(),
      };

      const response = await fetch(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          content: payload.message.length > 0 ? undefined : '📢 Nova publicação',
          embeds: [embed],
        }),
      });

      if (!response.ok) {
        const body = await response.text().catch(() => '');
        return {
          success: false,
          errorMessage: `Discord respondeu ${response.status}: ${body}`,
        };
      }

      return { success: true };
    } catch (error) {
      return {
        success: false,
        errorMessage: `Erro ao publicar no Discord: ${error instanceof Error ? error.message : String(error)}`,
      };
    }
  }
}
