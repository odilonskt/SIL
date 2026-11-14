// Só os campos que o bot realmente usa — o payload real do Telegram tem
// muito mais coisa (fotos, stickers, edições de mensagem, etc.) que a gente
// ignora de propósito.
export interface TelegramUpdate {
  update_id: number;
  message?: {
    message_id: number;
    chat: { id: number; type: 'private' | 'group' | 'supergroup' | 'channel'; title?: string };
    from?: { id: number };
    text?: string;
  };
}
