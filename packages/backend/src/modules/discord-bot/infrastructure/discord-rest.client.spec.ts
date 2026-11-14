import { ConfigService } from '@nestjs/config';
import { fetchWithTimeout } from '../../shared/http/fetch-with-timeout';
import { DiscordRestClient } from './discord-rest.client';

jest.mock('../../shared/http/fetch-with-timeout');

const mockedFetch = fetchWithTimeout as jest.MockedFunction<typeof fetchWithTimeout>;

describe('DiscordRestClient.registerCommands', () => {
  const config = (values: Record<string, string>) =>
    ({ get: (key: string) => values[key] }) as unknown as ConfigService;

  beforeEach(() => {
    mockedFetch.mockReset();
    mockedFetch.mockResolvedValue({ ok: true } as Response);
  });

  it('registra /logs só para quem tem Gerenciar Servidor e deixa /vincular aberto', async () => {
    const client = new DiscordRestClient(
      config({ DISCORD_BOT_TOKEN: 'token-falso', DISCORD_APPLICATION_ID: '123' }),
    );

    await client.registerCommands();

    expect(mockedFetch).toHaveBeenCalledTimes(1);
    const [url, init] = mockedFetch.mock.calls[0];
    expect(url).toBe('https://discord.com/api/v10/applications/123/commands');
    expect(init?.method).toBe('PUT');

    const commands = JSON.parse(init?.body as string) as {
      name: string;
      default_member_permissions?: string;
    }[];
    const byName = Object.fromEntries(commands.map((c) => [c.name, c]));
    expect(byName.logs.default_member_permissions).toBe('32');
    expect(byName.vincular).toBeDefined();
    expect(byName.vincular.default_member_permissions).toBeUndefined();
  });

  it('sem token ou sem application id não chama a API do Discord', async () => {
    await new DiscordRestClient(config({})).registerCommands();
    expect(mockedFetch).not.toHaveBeenCalled();
  });
});
