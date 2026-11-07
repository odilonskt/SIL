import { describePublisherContract } from '../../../__mocks__/publisher-contract';
import { TelegramPublisher } from './telegram.publisher';

describePublisherContract(
  'TelegramPublisher',
  () => new TelegramPublisher(),
  JSON.stringify({ botToken: 'tok', chatId: '1' }),
  undefined,
  {
    nonJson200Succeeds: false,
    unconfirmed200Succeeds: false,
    confirmation: { body: '{"ok":true,"result":{"message_id":1}}' },
  },
);

describe('TelegramPublisher: confirmação (#97)', () => {
  const credential = JSON.stringify({ botToken: 'tok', chatId: '1' });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it.each([
    ['ok: false', '{"ok":false,"description":"corpo-de-terceiro"}'],
    ['ok sem result.message_id', '{"ok":true,"result":{}}'],
  ])('200 com %s não confirma a publicação, sem retry', async (_nome, body) => {
    jest.spyOn(global, 'fetch').mockResolvedValue(new Response(body, { status: 200 }));

    const result = await new TelegramPublisher().publish(credential, { message: 'oferta' });

    expect(result).toMatchObject({ success: false });
    expect(result.retryable).not.toBe(true);
    expect(result.errorMessage).not.toContain('corpo-de-terceiro');
  });
});

describe('TelegramPublisher — escape de canal (#72) depois da substituição de variáveis', () => {
  const credential = JSON.stringify({ botToken: 'tok', chatId: '1' });
  let fetchSpy: jest.SpyInstance;

  beforeEach(() => {
    fetchSpy = jest.spyOn(global, 'fetch').mockResolvedValue(new Response('{}', { status: 200 }));
  });

  afterEach(() => {
    fetchSpy.mockRestore();
  });

  it('escapa <, > e & antes de enviar com parse_mode HTML (senão a API do Telegram rejeitaria)', async () => {
    const publisher = new TelegramPublisher();
    await publisher.publish(credential, {
      message: '<script>alert(1)</script> & "aspas" @everyone',
    });

    const [, init] = fetchSpy.mock.calls[0] as [string, RequestInit];
    const sentBody = JSON.parse(init.body as string) as { text: string };
    expect(sentBody.text).toBe('&lt;script&gt;alert(1)&lt;/script&gt; &amp; "aspas" @everyone');
    expect(sentBody.text).not.toContain('<script>');
  });

  // #72: só <, > e & precisam de escape no parse_mode HTML do Telegram; o apóstrofo não.
  it("escapa só o necessário: AT&T vira AT&amp;T e Men's continua intacto", async () => {
    await new TelegramPublisher().publish(credential, { message: "AT&T Men's" });

    const [, init] = fetchSpy.mock.calls[0] as [string, RequestInit];
    const sentBody = JSON.parse(init.body as string) as { text: string };
    expect(sentBody.text).toBe("AT&amp;T Men's");
  });
});
