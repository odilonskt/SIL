import { ApiClient, ApiError } from './client';

const SECRET = 'sk_super_secret_key';
const config = { apiUrl: 'http://localhost:3001', apiKey: SECRET };

const respond = (status: number, body: unknown = {}) =>
  jest.fn().mockResolvedValue(new Response(JSON.stringify(body), { status }));

describe('ApiClient', () => {
  it('envia X-API-Key no header e monta a query sem valores vazios', async () => {
    const fetchImpl = respond(200, { ok: true });
    const client = new ApiClient(config, { fetchImpl });

    await expect(
      client.get('public-api/products', { page: 2, search: undefined, category: '' }),
    ).resolves.toEqual({ ok: true });

    const [url, init] = fetchImpl.mock.calls[0];
    expect(String(url)).toBe('http://localhost:3001/public-api/products?page=2');
    expect(init.headers['X-API-Key']).toBe(SECRET);
    expect(String(url)).not.toContain(SECRET);
  });

  it.each([
    [401, /401/],
    [403, /403/],
    [429, /429/],
  ])('status %i vira ApiError sem vazar a chave', async (status, pattern) => {
    const client = new ApiClient(config, { fetchImpl: respond(status, { message: SECRET }) });
    const error = await client.get('x').catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).status).toBe(status);
    expect((error as ApiError).message).toMatch(pattern);
    expect((error as ApiError).message).not.toContain(SECRET);
  });

  it('timeout vira ApiError sem status', async () => {
    const timeout = Object.assign(new Error('aborted'), { name: 'TimeoutError' });
    const client = new ApiClient(config, { fetchImpl: jest.fn().mockRejectedValue(timeout) });
    const error = (await client.get('x').catch((e: unknown) => e)) as ApiError;

    expect(error).toBeInstanceOf(ApiError);
    expect(error.status).toBeNull();
    expect(error.message).toMatch(/Tempo esgotado/);
  });

  it('falha de rede não ecoa a mensagem original', async () => {
    const client = new ApiClient(config, {
      fetchImpl: jest.fn().mockRejectedValue(new Error(`connect failed ${SECRET}`)),
    });
    const error = (await client.get('x').catch((e: unknown) => e)) as ApiError;

    expect(error.message).not.toContain(SECRET);
  });
});
