import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { fetchWithTimeout } from '../shared/http/fetch-with-timeout';

interface TelegramApiError {
  description?: string;
}

interface TelegramGetChatMemberResponse {
  ok?: boolean;
  result?: { status?: string };
}

// Status de quem administra um grupo na API do Telegram (https://core.telegram.org/bots/api#chatmember).
const CHAT_ADMIN_STATUSES: readonly string[] = ['creator', 'administrator'];

/**
 * Client fino pra API do Bot do Telegram — só os métodos usados hoje (sendMessage e getChatMember). Sem SDK
 * externo: são poucos campos de payload e um fetch.
 */
@Injectable()
export class TelegramApiClient {
  private readonly logger = new Logger(TelegramApiClient.name);

  constructor(private readonly config: ConfigService) {}

  /** `true` se o Telegram aceitou a mensagem; `false` se não deu para enviar (sem token ou erro da API). */
  async sendMessage(
    chatId: string,
    text: string,
    options?: { replyToMessageId?: number },
  ): Promise<boolean> {
    const token = this.config.get<string>('TELEGRAM_BOT_TOKEN');
    if (!token) {
      this.logger.warn('TELEGRAM_BOT_TOKEN não configurado — mensagem não enviada.');
      return false;
    }

    const response = await fetchWithTimeout(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text,
        reply_to_message_id: options?.replyToMessageId,
      }),
    });

    if (!response.ok) {
      const body = (await response.json().catch(() => ({}))) as TelegramApiError;
      this.logger.error(
        `Falha ao enviar mensagem pro Telegram (chat ${chatId}): ${body.description ?? response.status}`,
      );
      return false;
    }
    return true;
  }

  /**
   * A pessoa é dona ou administradora do grupo? Pergunta ao próprio Telegram (`getChatMember`), nunca confia em
   * nada que venha na mensagem. Falha fechada: sem token, erro de rede/API, resposta inesperada ou qualquer outro
   * status (member, restricted, left, kicked) = `false`. Administrador anônimo (posta "como o grupo") não é
   * identificável por esta chamada e também dá `false`.
   */
  async isChatAdmin(chatId: string, userId: string): Promise<boolean> {
    const token = this.config.get<string>('TELEGRAM_BOT_TOKEN');
    if (!token) {
      this.logger.warn('TELEGRAM_BOT_TOKEN não configurado — admin do grupo não verificado.');
      return false;
    }

    try {
      const response = await fetchWithTimeout(
        `https://api.telegram.org/bot${token}/getChatMember`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ chat_id: chatId, user_id: userId }),
        },
      );
      if (!response.ok) {
        this.logger.warn(`getChatMember falhou (chat ${chatId}): HTTP ${response.status}`);
        return false;
      }
      const body = (await response.json()) as TelegramGetChatMemberResponse;
      return body.ok === true && CHAT_ADMIN_STATUSES.includes(body.result?.status ?? '');
    } catch (err) {
      // A mensagem do erro pode conter a URL (e portanto o token): loga só o nome do erro.
      this.logger.warn(
        `getChatMember indisponível (chat ${chatId}): ${err instanceof Error ? err.name : 'erro'}`,
      );
      return false;
    }
  }
}
