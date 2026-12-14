// Só os campos que o bot realmente usa — o payload real do Telegram tem
// muito mais coisa (fotos, stickers, edições de mensagem, etc.) que a gente
// ignora de propósito.
export type TelegramChatType = 'private' | 'group' | 'supergroup' | 'channel';

export interface TelegramMessage {
  message_id: number;
  chat: { id: number; type: TelegramChatType; title?: string };
  from?: { id: number };
  text?: string;
}

export interface TelegramUpdate {
  update_id: number;
  message?: TelegramMessage;
  // Postagem em canal: não traz `from` (só administradores postam em canal).
  channel_post?: TelegramMessage;
  // Mudança de status DO PRÓPRIO bot num chat (o Telegram só envia este update sobre o bot).
  my_chat_member?: {
    chat: { id: number; type: TelegramChatType; title?: string };
    new_chat_member?: { status?: string };
  };
}
