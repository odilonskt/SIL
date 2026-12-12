import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { fetchWithTimeout } from '../shared/http/fetch-with-timeout';

interface TelegramSendMessageError {
  description?: string;
}

/** Falha ao ENVIAR a resposta (o trabalho do comando já pode ter sido feito); mensagem fixa, sem token. */
export class TelegramReplyError extends Error {}

/**
 * Client fino pra API do Bot do Telegram — só o método usado hoje
 * (sendMessage). Sem SDK externo: são dois campos de payload e um fetch.
 */
@Injectable()
export class TelegramApiClient {
  private readonly logger = new Logger(TelegramApiClient.name);

  constructor(private readonly config: ConfigService) {}

  async sendMessage(
    chatId: string,
    text: string,
    options?: { replyToMessageId?: number },
  ): Promise<void> {
    const token = this.config.get<string>('TELEGRAM_BOT_TOKEN');
    if (!token) {
      this.logger.warn('TELEGRAM_BOT_TOKEN não configurado — mensagem não enviada.');
      return;
    }

    let response: Response;
    try {
      response = await fetchWithTimeout(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          text,
          reply_to_message_id: options?.replyToMessageId,
        }),
      });
    } catch {
      // Mensagem fixa: o erro do fetch pode trazer a URL com o token do bot.
      this.logger.error(`Falha de rede ao enviar mensagem pro Telegram (chat ${chatId}).`);
      throw new TelegramReplyError('Falha de rede ao enviar mensagem pro Telegram');
    }

    if (!response.ok) {
      const body = (await response.json().catch(() => ({}))) as TelegramSendMessageError;
      this.logger.error(
        `Falha ao enviar mensagem pro Telegram (chat ${chatId}): ${body.description ?? response.status}`,
      );
    }
  }
}
