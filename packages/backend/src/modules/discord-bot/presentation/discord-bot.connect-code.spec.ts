import { DiscordBotController } from './discord-bot.controller';

describe('DiscordBotController: POST connect-code (BR-CHAN-019)', () => {
  it('gera o código do usuário logado e devolve o comando pronto', async () => {
    const service = { createConnectCode: jest.fn().mockResolvedValue('abc123') };
    const controller = new DiscordBotController(service as never, {} as never);

    const result = await controller.createConnectCode({ userId: 'u1' } as never);

    expect(service.createConnectCode).toHaveBeenCalledWith('u1');
    expect(result).toEqual({
      code: 'abc123',
      command: '/conectar codigo:abc123',
      expiresInMinutes: 15,
    });
  });
});
