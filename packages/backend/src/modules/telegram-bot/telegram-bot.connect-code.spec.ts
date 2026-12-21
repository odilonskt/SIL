import { ForbiddenException } from '@nestjs/common';
import { TelegramBotController } from './telegram-bot.controller';

describe('TelegramBotController: POST connect-code (BR-CHAN-019)', () => {
  const user = { userId: 'u1' } as never;
  const build = (username?: string) => {
    const service = { createConnectCode: jest.fn().mockResolvedValue('abc123') };
    const config = { get: jest.fn().mockReturnValue(username) };
    const controller = new TelegramBotController(service as never, config as never, {} as never);
    return { controller, service };
  };

  it('gera o código do usuário logado e devolve o comando pronto, sem o token do bot', async () => {
    const { controller, service } = build('sil_bot');

    const result = await controller.createConnectCode(user);

    expect(service.createConnectCode).toHaveBeenCalledWith('u1');
    expect(result).toEqual({
      code: 'abc123',
      command: '/conectar abc123',
      botUsername: 'sil_bot',
      expiresInMinutes: 15,
    });
  });

  it('sem TELEGRAM_BOT_USERNAME o bot não está configurado: 403 e nenhum código é gerado', async () => {
    const { controller, service } = build(undefined);

    await expect(controller.createConnectCode(user)).rejects.toBeInstanceOf(ForbiddenException);
    expect(service.createConnectCode).not.toHaveBeenCalled();
  });
});
