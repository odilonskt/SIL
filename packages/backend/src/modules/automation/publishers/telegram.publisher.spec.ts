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

// BR-CONT-007: foto + legenda acima de 1024 é recusada pela API com HTTP 400. O erro registrado precisa dizer isso,
// com mensagem FIXA nossa (publisher-errors: nunca repassar o texto de terceiros).
describe('TelegramPublisher: legenda de foto longa demais', () => {
  const credential = JSON.stringify({ botToken: 'tok', chatId: '1' });
  const withPhoto = { message: 'x'.repeat(1100), imageUrl: 'https://cdn.test/a.jpg' };

  afterEach(() => {
    jest.restoreAllMocks();
  });

  const respond = (status: number, body: string) =>
    jest.spyOn(global, 'fetch').mockResolvedValue(new Response(body, { status }));

  it('400 "caption is too long": mensagem fixa com o limite, sem retry e sem repassar o texto do Telegram', async () => {
    respond(
      400,
      '{"ok":false,"error_code":400,"description":"Bad Request: message caption is too long"}',
    );

    const result = await new TelegramPublisher().publish(credential, withPhoto);

    expect(result).toEqual({ success: false, errorMessage: expect.stringContaining('1024') });
    expect(result.errorMessage).not.toContain('Bad Request');
    expect(result.errorMessage).not.toContain('caption is too long');
  });

  it('outro 400 continua com a mensagem genérica', async () => {
    respond(400, '{"ok":false,"error_code":400,"description":"Bad Request: chat not found"}');

    const result = await new TelegramPublisher().publish(credential, withPhoto);

    expect(result.errorMessage).toBe('Telegram respondeu 400');
  });

  it('400 sem corpo JSON continua com a mensagem genérica', async () => {
    respond(400, '<html>bad gateway</html>');

    const result = await new TelegramPublisher().publish(credential, withPhoto);

    expect(result.errorMessage).toBe('Telegram respondeu 400');
  });

  it('o limite só vale para o 400: 429 continua retryable', async () => {
    respond(429, '{"ok":false,"error_code":429,"description":"Too Many Requests"}');

    const result = await new TelegramPublisher().publish(credential, withPhoto);

    expect(result).toMatchObject({ success: false, retryable: true });
  });
});
