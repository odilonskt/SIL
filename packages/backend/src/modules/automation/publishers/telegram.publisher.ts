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

interface TelegramCredential {
  botToken: string;
  chatId: string;
}

const LABEL = 'Telegram';

// A API do Telegram é chamada com parse_mode: 'HTML' — o texto PRECISA ser
// HTML válido, senão a API recusa a mensagem inteira. `renderTemplate`
// (módulo content) devolve texto puro de propósito (issue #72: escape de
// canal é responsabilidade do publisher, depois da substituição de
// variáveis) — este escape é essa responsabilidade pro Telegram
// especificamente, não uma segunda engine de template.
function escapeTelegramHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

@Injectable()
export class TelegramPublisher implements SocialPublisher {
  async publish(credential: string, payload: SocialPublishPayload): Promise<SocialPublishResult> {
    const cred = parseCredential<TelegramCredential>(credential);
    if (!cred) {
      return invalidCredentialFailure(LABEL);
    }

    const { botToken, chatId } = cred;
    if (!botToken || !chatId) {
      return {
        success: false,
        errorMessage: 'Credencial de Telegram inválida (botToken ou chatId ausentes)',
      };
    }

    const message = escapeTelegramHtml(payload.message);
    const method = payload.imageUrl ? 'sendPhoto' : 'sendMessage';
    const body = payload.imageUrl
      ? { chat_id: chatId, photo: payload.imageUrl, caption: message, parse_mode: 'HTML' }
      : { chat_id: chatId, text: message, parse_mode: 'HTML' };

    const response = await safeFetch(`https://api.telegram.org/bot${botToken}/${method}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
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
