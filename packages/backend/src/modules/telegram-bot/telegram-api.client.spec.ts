import { ConfigService } from '@nestjs/config';
import { fetchWithTimeout } from '../shared/http/fetch-with-timeout';
import { TelegramApiClient } from './telegram-api.client';

jest.mock('../shared/http/fetch-with-timeout');

const mockedFetch = fetchWithTimeout as jest.MockedFunction<typeof fetchWithTimeout>;
const TOKEN = 'TOKEN-FALSO-123:abc';

const json = (body: unknown, ok = true, status = 200) =>
  ({ ok, status, json: async () => body }) as unknown as Response;

describe('TelegramApiClient', () => {
  const build = (values: Record<string, string> = { TELEGRAM_BOT_TOKEN: TOKEN }) =>
    new TelegramApiClient({ get: (key: string) => values[key] } as unknown as ConfigService);

  beforeEach(() => mockedFetch.mockReset());

  describe('isChatAdmin', () => {
    it.each(['creator', 'administrator'])('status %s é admin', async (status) => {
      mockedFetch.mockResolvedValue(json({ ok: true, result: { status } }));

      await expect(build().isChatAdmin('-100123', '777')).resolves.toBe(true);
    });

    it.each(['member', 'restricted', 'left', 'kicked', '', 'ADMINISTRATOR'])(
      'status %j não é admin',
      async (status) => {
        mockedFetch.mockResolvedValue(json({ ok: true, result: { status } }));

        await expect(build().isChatAdmin('-100123', '777')).resolves.toBe(false);
      },
    );

    it('pergunta ao Telegram (getChatMember) pelo chat e pelo usuário certos', async () => {
      mockedFetch.mockResolvedValue(json({ ok: true, result: { status: 'member' } }));

      await build().isChatAdmin('-100123', '777');

      const [url, init] = mockedFetch.mock.calls[0];
      expect(url).toBe(`https://api.telegram.org/bot${TOKEN}/getChatMember`);
      expect(JSON.parse(init?.body as string)).toEqual({ chat_id: '-100123', user_id: '777' });
    });

    it.each([
      [
        'ok:false com status admin (resposta incoerente)',
        json({ ok: false, result: { status: 'administrator' } }),
      ],
      ['sem result', json({ ok: true })],
      ['HTTP 400 (ex.: usuário não está no chat)', json({ ok: false }, false, 400)],
      ['HTTP 500', json({}, false, 500)],
    ])('falha fechada: %s', async (_label, response) => {
      mockedFetch.mockResolvedValue(response);

      await expect(build().isChatAdmin('-100123', '777')).resolves.toBe(false);
    });

    it('falha fechada em erro de rede, e o log não contém o token', async () => {
      mockedFetch.mockRejectedValue(
        new Error(`request to https://api.telegram.org/bot${TOKEN}/getChatMember failed`),
      );
      const client = build();
      const warn = jest.spyOn((client as any).logger, 'warn').mockImplementation(() => undefined);

      await expect(client.isChatAdmin('-100123', '777')).resolves.toBe(false);

      expect(warn).toHaveBeenCalled();
      expect(JSON.stringify(warn.mock.calls)).not.toContain(TOKEN);
    });

    it('sem token configurado: false e nem chama a API', async () => {
      await expect(build({}).isChatAdmin('-100123', '777')).resolves.toBe(false);

      expect(mockedFetch).not.toHaveBeenCalled();
    });
  });

  describe('sendMessage devolve se o Telegram aceitou', () => {
    it('true quando a API responde ok', async () => {
      mockedFetch.mockResolvedValue(json({ ok: true }));

      await expect(build().sendMessage('777', 'oi')).resolves.toBe(true);
    });

    it('false quando a API recusa (ex.: o usuário nunca abriu conversa com o bot)', async () => {
      mockedFetch.mockResolvedValue(
        json({ ok: false, description: "Forbidden: bot can't initiate conversation" }, false, 403),
      );

      await expect(build().sendMessage('777', 'oi')).resolves.toBe(false);
    });

    it('false sem token, sem chamar a API', async () => {
      await expect(build({}).sendMessage('777', 'oi')).resolves.toBe(false);

      expect(mockedFetch).not.toHaveBeenCalled();
    });
  });
});
