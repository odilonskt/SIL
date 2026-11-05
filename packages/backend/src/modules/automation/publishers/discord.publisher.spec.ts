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

  // GAP CONHECIDO (não corrigido por esta change, ver relatório da change
  // validar-templates-de-conteudo): a issue #72 (escape por canal) não tem
  // nenhuma implementação pra Discord hoje. `renderTemplate` SHALL devolver
  // texto puro (design.md "Escape de canal depois da substituição") e este
  // teste prova só a ORDEM do contrato — o texto chega ao payload do
  // webhook exatamente como renderizado, sem escapar `@everyone`/markdown.
  // Quando #72 for implementado pra Discord, este teste deve passar a
  // esperar `@​everyone` (ou equivalente) em vez do valor bruto.
  it('hoje, @everyone e markdown chegam ao Discord sem neutralização (documentando o gap, não validando segurança)', async () => {
    const publisher = new DiscordPublisher();
    await publisher.publish(credential, { message: '@everyone **oferta** <script>x</script>' });

    const [, init] = fetchSpy.mock.calls[0] as [string, RequestInit];
    const sentBody = JSON.parse(init.body as string) as { embeds: [{ description: string }] };
    expect(sentBody.embeds[0].description).toBe('@everyone **oferta** <script>x</script>');
  });
});
