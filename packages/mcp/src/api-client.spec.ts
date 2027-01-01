import { ApiClient, ApiError, FetchFn } from './api-client';

const KEY = 'ak_live_super_secret_value_123';
const BASE = 'http://127.0.0.1:3001/api/v1';

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

function clientWith(fetchFn: jest.Mock): ApiClient {
  return new ApiClient(BASE, KEY, fetchFn as unknown as FetchFn, 50);
}

async function errorOf(promise: Promise<unknown>): Promise<ApiError> {
  try {
    await promise;
  } catch (error) {
    return error as ApiError;
  }
  throw new Error('expected the request to fail');
}

describe('ApiClient', () => {
  it('sends the key in the X-API-Key header and the query in the url', async () => {
    const fetchFn = jest.fn().mockResolvedValue(jsonResponse(200, { ok: true }));

    await expect(clientWith(fetchFn).get('public-api/products', { page: 2, search: undefined })).resolves.toEqual({
      ok: true,
    });

    const [url, init] = fetchFn.mock.calls[0];
    expect(String(url)).toBe(`${BASE}/public-api/products?page=2`);
    expect(init.method).toBe('GET');
    expect(init.headers['X-API-Key']).toBe(KEY);
    expect(String(url)).not.toContain(KEY);
  });

  it.each([
    [401, /nova chave/],
    [404, /não encontrado/],
    [429, /Tente novamente em instantes/],
    [503, /indisponível/],
  ])('maps HTTP %i to a readable error without the key', async (status, pattern) => {
    const fetchFn = jest.fn().mockResolvedValue(jsonResponse(status, { message: 'x' }));

    const error = await errorOf(clientWith(fetchFn).get('public-api/products'));

    expect(error).toBeInstanceOf(ApiError);
    expect(error.status).toBe(status);
    expect(error.message).toMatch(pattern);
    expect(error.message).not.toContain(KEY);
  });

  it('does not follow redirects, so the key never reaches another host', async () => {
    const fetchFn = jest
      .fn()
      .mockResolvedValue(new Response(null, { status: 302, headers: { Location: 'https://outro.example.com/x' } }));

    const error = await errorOf(clientWith(fetchFn).get('public-api/products'));

    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(fetchFn.mock.calls[0][1].redirect).toBe('manual');
    expect(error).toBeInstanceOf(ApiError);
    expect(error.message).toMatch(/redirecionamento/);
    expect(error.message).not.toContain(KEY);
  });

  it('includes the API reason on 403 (monthly quota)', async () => {
    const fetchFn = jest
      .fn()
      .mockResolvedValue(jsonResponse(403, { message: 'Limite mensal de requisições da API do plano atual foi atingido' }));

    const error = await errorOf(clientWith(fetchFn).get('public-api/analytics/stats'));

    expect(error.status).toBe(403);
    expect(error.message).toMatch(/Limite mensal/);
  });

  it('maps a network failure to an unavailability error', async () => {
    const fetchFn = jest.fn().mockRejectedValue(new TypeError('fetch failed'));

    const error = await errorOf(clientWith(fetchFn).get('public-api/products'));

    expect(error.message).toMatch(/Não foi possível conectar/);
    expect(error.message).not.toContain(KEY);
  });

  it('maps a timeout to a timeout error and does not retry', async () => {
    const fetchFn = jest.fn().mockImplementation(
      (_url: URL, init: RequestInit) =>
        new Promise((_resolve, reject) => {
          init.signal?.addEventListener('abort', () => reject(init.signal?.reason));
        }),
    );

    const error = await errorOf(clientWith(fetchFn).get('public-api/products'));

    expect(error.message).toMatch(/não respondeu/);
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });
});

describe('ApiClient.post', () => {
  it('envia o corpo em JSON com a chave', async () => {
    const fetchFn = jest.fn().mockResolvedValue(jsonResponse(201, { id: 'p1' }));

    await expect(clientWith(fetchFn).post('public-api/posts', { message: 'oi' })).resolves.toEqual({ id: 'p1' });

    const [, init] = fetchFn.mock.calls[0];
    expect(init.method).toBe('POST');
    expect(init.body).toBe('{"message":"oi"}');
    expect(init.headers['X-API-Key']).toBe(KEY);
  });

  it.each([
    ['falha de rede', () => Promise.reject(new Error('boom'))],
    ['erro 500', () => Promise.resolve(jsonResponse(500, {}))],
  ])('em %s manda não repetir, porque o post pode ter sido criado', async (_caso, answer) => {
    const fetchFn = jest.fn(answer);

    const error = await errorOf(clientWith(fetchFn).post('public-api/posts', {}));

    expect(error.message).toMatch(/Não repita/);
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it('repassa o motivo da recusa', async () => {
    const fetchFn = jest.fn().mockResolvedValue(jsonResponse(429, { message: 'Há outra publicação neste canal' }));

    const error = await errorOf(clientWith(fetchFn).post('public-api/posts', {}));

    expect(error.message).toMatch(/outra publicação/);
  });
});
