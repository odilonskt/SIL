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

interface DiscordCredential {
  webhookUrl: string;
}

const LABEL = 'Discord';

@Injectable()
export class DiscordPublisher implements SocialPublisher {
  async publish(credential: string, payload: SocialPublishPayload): Promise<SocialPublishResult> {
    const cred = parseCredential<DiscordCredential>(credential);
    if (!cred) {
      return invalidCredentialFailure(LABEL);
    }

    if (!cred.webhookUrl) {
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

    const response = await safeFetch(cred.webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        content: payload.message.length > 0 ? undefined : '📢 Nova publicação',
        embeds: [embed],
        // O texto vem de template ou do usuário: nenhuma menção (@everyone, @here, cargo ou usuário) deve notificar
        // ninguém. Dentro de embed o Discord já não notifica; isto cobre também o `content` e qualquer mudança futura.
        allowed_mentions: { parse: [] },
      }),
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
