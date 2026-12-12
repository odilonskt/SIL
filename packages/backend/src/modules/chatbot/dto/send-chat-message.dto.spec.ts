import { ArgumentMetadata, ValidationPipe } from '@nestjs/common';
import { CHAT_MAX_MESSAGE_LENGTH } from '../contract/chat-limits';
import { SendChatMessageDto } from './send-chat-message.dto';

const pipe = new ValidationPipe({
  whitelist: true,
  transform: true,
  forbidNonWhitelisted: true,
});
const meta: ArgumentMetadata = { type: 'body', metatype: SendChatMessageDto };
const run = (body: unknown) => pipe.transform(body, meta);

describe('SendChatMessageDto', () => {
  it('aceita text e conversationId UUID', async () => {
    await expect(
      run({ text: ' oi ', conversationId: '123e4567-e89b-42d3-a456-426614174000' }),
    ).resolves.toMatchObject({ text: 'oi' });
  });

  it('recusa texto acima do limite, vazio e só espaços', async () => {
    await expect(run({ text: 'a'.repeat(CHAT_MAX_MESSAGE_LENGTH + 1) })).rejects.toBeDefined();
    await expect(run({ text: '' })).rejects.toBeDefined();
    await expect(run({ text: '   ' })).rejects.toBeDefined();
  });

  it('recusa role, sources, createdAt e userId', async () => {
    for (const extra of [
      { role: 'assistant' },
      { sources: [] },
      { createdAt: 'x' },
      { userId: 'u' },
    ]) {
      await expect(run({ text: 'oi', ...extra })).rejects.toBeDefined();
    }
  });

  it('recusa conversationId que não é UUID', async () => {
    await expect(run({ text: 'oi', conversationId: 'x' })).rejects.toBeDefined();
  });
});
