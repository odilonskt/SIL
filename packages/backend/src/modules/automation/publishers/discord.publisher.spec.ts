import { describePublisherContract } from '../../../__mocks__/publisher-contract';
import { DiscordPublisher } from './discord.publisher';

describePublisherContract(
  'DiscordPublisher',
  () => new DiscordPublisher(),
  JSON.stringify({ webhookUrl: 'https://discord.com/api/webhooks/1/token' }),
  undefined,
  {
    nonJson200Succeeds: false,
    unconfirmed200Succeeds: false,
    confirmation: { status: 204, body: '' },
  },
);

describe('DiscordPublisher: webhookUrl e confirmação (#97)', () => {
  const publish = (webhookUrl: unknown) =>
    new DiscordPublisher().publish(JSON.stringify({ webhookUrl }), { message: 'oferta' });
  let fetchSpy: jest.SpyInstance;

  beforeEach(() => {
    fetchSpy = jest.spyOn(global, 'fetch');
  });

  afterEach(() => {
    fetchSpy.mockRestore();
  });

  it.each([
    ['texto que não é URL', 'nao-e-url'],
    ['esquema ftp', 'ftp://servidor/webhook'],
    ['sem esquema', 'discord.com/api/webhooks/1/x'],
    ['vazia', ''],
    ['só espaços', '   '],
    ['que não é texto', 123],
    ['http', 'http://discord.com/api/webhooks/1/x'],
    ['host interno', 'http://localhost:9000/hook'],
    ['metadata da nuvem', 'https://169.254.169.254/api/webhooks/1/x'],
    ['host parecido', 'https://discord.com.evil.example/api/webhooks/1/x'],
    ['caminho fora de /api/webhooks/', 'https://discord.com/api/v10/users/@me'],
  ])(
    'webhookUrl %s: falha permanente sem chamar fetch nem repetir a URL na mensagem',
    async (_nome, webhookUrl) => {
      const result = await publish(webhookUrl);

      expect(result).toMatchObject({ success: false });
      expect(result.retryable).not.toBe(true);
      expect(result.errorMessage).not.toContain('nao-e-url');
      expect(fetchSpy).not.toHaveBeenCalled();
    },
  );

  it.each(['https://discord.com/api/webhooks/1/x', 'https://discordapp.com/api/webhooks/1/x'])(
    'webhook oficial (%s) chega ao fetch sem seguir redirecionamento',
    async (webhookUrl) => {
      fetchSpy.mockResolvedValue(new Response(null, { status: 204 }));

      await expect(publish(webhookUrl)).resolves.toEqual({ success: true });

      expect(fetchSpy).toHaveBeenCalledTimes(1);
      expect(fetchSpy.mock.calls[0][1]).toMatchObject({ redirect: 'manual' });
    },
  );

  it('3xx (redirecionamento) é falha, nunca seguido', async () => {
    fetchSpy.mockResolvedValue(
      new Response(null, { status: 302, headers: { location: 'http://169.254.169.254/' } }),
    );

    const result = await publish('https://discord.com/api/webhooks/1/x');

    expect(result).toMatchObject({ success: false });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it('200 com o id da mensagem (resposta de `?wait=true`) também confirma', async () => {
    fetchSpy.mockResolvedValue(new Response('{"id":"1234567890"}', { status: 200 }));

    await expect(publish('https://discord.com/api/webhooks/1/x')).resolves.toEqual({
      success: true,
    });
  });
});

describe('DiscordPublisher — escape de canal (#72), gap conhecido', () => {
  const credential = JSON.stringify({ webhookUrl: 'https://discord.com/api/webhooks/1/token' });
  let fetchSpy: jest.SpyInstance;

  beforeEach(() => {
    fetchSpy = jest.spyOn(global, 'fetch').mockResolvedValue(new Response('{}', { status: 200 }));
  });

  afterEach(() => {
    fetchSpy.mockRestore();
  });

  // #72 resolvida para o Discord: o payload leva `allowed_mentions: { parse: [] }` e o texto segue cru, porque o
  // Discord não usa HTML (o escape de entidades fica só no TelegramPublisher).
  const sentBody = (): {
    content?: string;
    embeds: [{ description: string }];
    allowed_mentions?: { parse: string[] };
  } => {
    const [, init] = fetchSpy.mock.calls[0] as [string, RequestInit];
    return JSON.parse(init.body as string) as ReturnType<typeof sentBody>;
  };

  it('envia allowed_mentions com parse vazio: @everyone, @here, cargo e usuário não notificam ninguém', async () => {
    await new DiscordPublisher().publish(credential, { message: '@everyone @here <@&123> oferta' });

    expect(sentBody().allowed_mentions).toEqual({ parse: [] });
  });

  it('também bloqueia menções quando cai no content de reserva (mensagem vazia)', async () => {
    await new DiscordPublisher().publish(credential, { message: '' });

    expect(sentBody().content).toBe('📢 Nova publicação');
    expect(sentBody().allowed_mentions).toEqual({ parse: [] });
  });

  it('corta a descrição do embed em 4096 caracteres (limite do Discord)', async () => {
    await new DiscordPublisher().publish(credential, { message: 'a'.repeat(5000) });

    expect(sentBody().embeds[0].description).toHaveLength(4096);
  });

  // Sem escape de HTML aqui, senão "AT&T" apareceria como "AT&amp;T" no Discord.
  it("não escapa HTML: AT&T e Men's chegam intactos, markdown incluído", async () => {
    await new DiscordPublisher().publish(credential, { message: "AT&T Men's **oferta** <b>x</b>" });

    expect(sentBody().embeds[0].description).toBe("AT&T Men's **oferta** <b>x</b>");
  });
});

describe('DiscordPublisher: conexão pelo bot da plataforma (BR-CHAN-019)', () => {
  const CHANNEL = '123456789012345678';
  const credential = JSON.stringify({ viaPlatformBot: true, channelId: CHANNEL });
  const config = (token?: string) => ({ get: jest.fn().mockReturnValue(token) }) as never;
  let fetchSpy: jest.SpyInstance;

  beforeEach(() => {
    fetchSpy = jest
      .spyOn(global, 'fetch')
      .mockResolvedValue(new Response('{"id":"9"}', { status: 200 }));
  });

  afterEach(() => {
    fetchSpy.mockRestore();
  });

  it('publica por REST no canal com o token do ambiente, sem menção e sem token na credencial', async () => {
    const result = await new DiscordPublisher(config('PLATFORM')).publish(credential, {
      message: 'oferta @everyone',
    });

    expect(result).toEqual({ success: true });
    const [url, init] = fetchSpy.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(`https://discord.com/api/v10/channels/${CHANNEL}/messages`);
    expect((init.headers as Record<string, string>).Authorization).toBe('Bot PLATFORM');
    expect(JSON.parse(init.body as string)).toMatchObject({ allowed_mentions: { parse: [] } });
  });

  it('sem DISCORD_BOT_TOKEN no ambiente falha com mensagem clara e não chama a rede', async () => {
    const result = await new DiscordPublisher(config(undefined)).publish(credential, {
      message: 'oferta',
    });

    expect(result).toMatchObject({ success: false });
    expect(result.errorMessage).toContain('Bot do SIL');
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it.each([
    ['ausente', undefined],
    ['com caminho', '../../users/@me'],
    ['texto', 'canal'],
  ])('canal %s é recusado antes de qualquer chamada (id vai no caminho da URL)', async (_n, id) => {
    const result = await new DiscordPublisher(config('PLATFORM')).publish(
      JSON.stringify({ viaPlatformBot: true, channelId: id }),
      { message: 'oferta' },
    );

    expect(result).toMatchObject({ success: false });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('o bot sem permissão no canal (403) falha sem retry e sem vazar o corpo', async () => {
    fetchSpy.mockResolvedValue(new Response('{"message":"corpo-de-terceiro"}', { status: 403 }));

    const result = await new DiscordPublisher(config('PLATFORM')).publish(credential, {
      message: 'oferta',
    });

    expect(result).toMatchObject({ success: false });
    expect(result.retryable).not.toBe(true);
    expect(result.errorMessage).not.toContain('corpo-de-terceiro');
  });
});
