import { hasId, isHttpUrl, readJson, unconfirmedFailure } from './publisher-errors';

describe('isHttpUrl', () => {
  it.each(['https://discord.com/api/webhooks/1/x', 'http://localhost:9000/hook'])(
    'aceita %s',
    (value) => {
      expect(isHttpUrl(value)).toBe(true);
    },
  );

  it.each([
    ['texto que não é URL', 'nao-e-url'],
    ['esquema ftp', 'ftp://servidor/x'],
    ['esquema javascript', 'javascript:alert(1)'],
    ['host:porta sem esquema', 'localhost:3000'],
    ['vazia', ''],
    ['só espaços', '   '],
    ['número', 123],
    ['nulo', null],
    ['indefinido', undefined],
  ])('recusa %s', (_nome, value) => {
    expect(isHttpUrl(value)).toBe(false);
  });
});

describe('hasId', () => {
  it.each(['wamid.ABC', '1', 42, 4297000000000000])('aceita %j', (value) => {
    expect(hasId(value)).toBe(true);
  });

  it.each(['', null, undefined, {}, [], true, NaN, Infinity])('recusa %j', (value) => {
    expect(hasId(value)).toBe(false);
  });
});

describe('unconfirmedFailure', () => {
  it('é permanente e usa mensagem fixa com o nome do canal', () => {
    const result = unconfirmedFailure('Telegram');

    expect(result).toEqual({ success: false, errorMessage: 'Telegram não confirmou a publicação' });
    expect(result.retryable).toBeUndefined();
  });
});

describe('readJson', () => {
  const from = (body: string) => new Response(body, { status: 200 });

  it('devolve o objeto JSON', async () => {
    await expect(readJson(from('{"id":"1"}'))).resolves.toEqual({ id: '1' });
  });

  it.each([
    ['HTML', '<html>ok</html>'],
    ['null', 'null'],
    ['número', '42'],
    ['texto', '"ok"'],
    ['vazio', ''],
  ])('devolve o fallback para %s (nunca null nem primitivo)', async (_nome, body) => {
    await expect(readJson(from(body))).resolves.toEqual({});
    await expect(readJson(from(body), [])).resolves.toEqual([]);
  });

  it('mantém uma lista JSON (o Postiz responde com array)', async () => {
    await expect(readJson<unknown[]>(from('[{"postId":"p1"}]'), [])).resolves.toEqual([
      { postId: 'p1' },
    ]);
  });
});
