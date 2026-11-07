import { describePublisherContract } from '../../../__mocks__/publisher-contract';
import { DiscordPublisher } from './discord.publisher';

describePublisherContract(
  'DiscordPublisher',
  () => new DiscordPublisher(),
  JSON.stringify({ webhookUrl: 'https://discord.example/webhook' }),
);

describe('DiscordPublisher — escape de canal (#72), gap conhecido', () => {
  const credential = JSON.stringify({ webhookUrl: 'https://discord.example/webhook' });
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

  // Sem escape de HTML aqui, senão "AT&T" apareceria como "AT&amp;T" no Discord.
  it("não escapa HTML: AT&T e Men's chegam intactos, markdown incluído", async () => {
    await new DiscordPublisher().publish(credential, { message: "AT&T Men's **oferta** <b>x</b>" });

    expect(sentBody().embeds[0].description).toBe("AT&T Men's **oferta** <b>x</b>");
  });
});
