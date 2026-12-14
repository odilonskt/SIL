import { ConfigService } from '@nestjs/config';
import { TelegramApiClient } from './telegram-api.client';

describe('TelegramApiClient.sendMessage', () => {
  const TOKEN = '123:SEGREDO';
  let client: TelegramApiClient;
  let fetchSpy: jest.SpyInstance;
  let errorSpy: jest.SpyInstance;

  beforeEach(() => {
    client = new TelegramApiClient({ get: () => TOKEN } as unknown as ConfigService);
    fetchSpy = jest.spyOn(global, 'fetch');
    errorSpy = jest
      .spyOn((client as unknown as { logger: { error: () => void } }).logger, 'error')
      .mockImplementation(() => undefined);
  });

  afterEach(() => fetchSpy.mockRestore());

  it('falha de rede rejeita com erro sem token e não vaza a URL no log', async () => {
    fetchSpy.mockRejectedValue(new Error(`fetch failed https://api.telegram.org/bot${TOKEN}/x`));

    const failure = await client.sendMessage('1', 'oi').catch((e: Error) => e);

    expect(failure).toBeInstanceOf(Error);
    expect((failure as Error).message).not.toContain('SEGREDO');

    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(errorSpy.mock.calls)).not.toContain('SEGREDO');
  });

  it('resposta não ok registra só a description da API', async () => {
    fetchSpy.mockResolvedValue(
      new Response(JSON.stringify({ description: 'chat not found' }), { status: 400 }),
    );

    await client.sendMessage('1', 'oi');

    expect(errorSpy.mock.calls[0][0]).toContain('chat not found');
  });
});
