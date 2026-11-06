import { describePublisherContract } from '../../../__mocks__/publisher-contract';
import { DiscordPublisher } from './discord.publisher';

describePublisherContract(
  'DiscordPublisher',
  () => new DiscordPublisher(),
  JSON.stringify({ webhookUrl: 'https://discord.example/webhook' }),
);

describe('DiscordPublisher — escape de canal (#72)', () => {
  const credential = JSON.stringify({ webhookUrl: 'https://discord.example/webhook' });
  let fetchSpy: jest.SpyInstance;

  beforeEach(() => {
    fetchSpy = jest.spyOn(global, 'fetch').mockResolvedValue(new Response('{}', { status: 200 }));
  });

  afterEach(() => {
    fetchSpy.mockRestore();
  });

  // O texto da oferta continua chegando cru ao embed (renderTemplate SHALL
  // devolver texto puro, design.md da change validar-templates-de-conteudo —
  // não redeclarado aqui). A mitigação de #72 pro Discord não é escapar o
  // texto, é `allowed_mentions: { parse: [] }` no corpo do webhook: mesmo
  // com `@everyone`/markdown cru na description, o Discord nunca notifica
  // ninguém no canal por causa desse campo.
  it('texto da oferta continua cru no embed (a mitigação é allowed_mentions, não escape de texto)', async () => {
    const publisher = new DiscordPublisher();
    await publisher.publish(credential, { message: '@everyone **oferta** <script>x</script>' });

    const [, init] = fetchSpy.mock.calls[0] as [string, RequestInit];
    const sentBody = JSON.parse(init.body as string) as { embeds: [{ description: string }] };
    expect(sentBody.embeds[0].description).toBe('@everyone **oferta** <script>x</script>');
  });

  it('mensagem com @everyone/@here: o corpo enviado ao webhook inclui allowed_mentions: { parse: [] }', async () => {
    const publisher = new DiscordPublisher();
    await publisher.publish(credential, { message: '@everyone confira a oferta, @here' });

    const [, init] = fetchSpy.mock.calls[0] as [string, RequestInit];
    const sentBody = JSON.parse(init.body as string) as { allowed_mentions?: { parse: string[] } };
    expect(sentBody.allowed_mentions).toEqual({ parse: [] });
  });

  it('allowed_mentions: { parse: [] } é enviado mesmo sem menção no texto (sempre presente, não condicional)', async () => {
    const publisher = new DiscordPublisher();
    await publisher.publish(credential, { message: 'oferta normal, sem menção' });

    const [, init] = fetchSpy.mock.calls[0] as [string, RequestInit];
    const sentBody = JSON.parse(init.body as string) as { allowed_mentions?: { parse: string[] } };
    expect(sentBody.allowed_mentions).toEqual({ parse: [] });
  });
});
