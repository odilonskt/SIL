import { Injectable } from '@nestjs/common';
import { TELEGRAM_PHOTO_CAPTION_LIMIT } from '../../content/channel-char-limits';
import {
  hasId,
  httpFailure,
  invalidCredentialFailure,
  networkFailure,
  parseCredential,
  readJson,
  safeFetch,
  unconfirmedFailure,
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

interface TelegramResponse {
  ok?: boolean;
  result?: { message_id?: number };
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

// A `description` do Telegram é texto de terceiros: só é lida para RECONHECER este erro, nunca repassada.
async function isCaptionTooLong(response: Response): Promise<boolean> {
  const { description } = await readJson<{ description?: unknown }>(response);
  return typeof description === 'string' && /caption is too long/i.test(description);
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
      // Foto com legenda acima do limite é recusada com 400 (BR-CONT-007): o erro registrado diz a causa, com
      // mensagem fixa nossa. Qualquer outro 400 segue com a mensagem genérica.
      if (response.status === 400 && (await isCaptionTooLong(response))) {
        return {
          success: false,
          errorMessage: `Telegram recusou a legenda: posts com foto aceitam até ${TELEGRAM_PHOTO_CAPTION_LIMIT} caracteres`,
        };
      }
      return httpFailure(LABEL, response.status);
    }

    // A Bot API sempre responde `{ ok, result }`; a Message enviada traz `message_id`. HTML de gateway com 200 não.
    const sent = await readJson<TelegramResponse>(response);
    if (sent.ok !== true || !hasId(sent.result?.message_id)) {
      return unconfirmedFailure(LABEL);
    }

    return { success: true };
  }
}
