import { describePublisherContract } from '../../../__mocks__/publisher-contract';
import { DiscordPublisher } from './discord.publisher';

describePublisherContract(
  'DiscordPublisher',
  () => new DiscordPublisher(),
  JSON.stringify({ webhookUrl: 'https://discord.example/webhook' }),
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

  it.each(['https://discord.com/api/webhooks/1/x', 'http://localhost:9000/hook'])(
    'webhookUrl http/https válida (%s) chega ao fetch',
    async (webhookUrl) => {
      fetchSpy.mockResolvedValue(new Response(null, { status: 204 }));

      await expect(publish(webhookUrl)).resolves.toEqual({ success: true });

      expect(fetchSpy).toHaveBeenCalledTimes(1);
    },
  );

  it('200 com o id da mensagem (resposta de `?wait=true`) também confirma', async () => {
    fetchSpy.mockResolvedValue(new Response('{"id":"1234567890"}', { status: 200 }));

    await expect(publish('https://discord.com/api/webhooks/1/x')).resolves.toEqual({
      success: true,
    });
  });
});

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
