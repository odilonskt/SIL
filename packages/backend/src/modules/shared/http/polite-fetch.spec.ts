import { egressDns } from './egress-guard';
import { ResponseTooLargeError, egressTransport } from './safe-fetch';
import { PoliteOptions, politeFetchText } from './polite-fetch';

const PAGE = 'https://loja.exemplo.com/p/1';
const ROBOTS = 'https://loja.exemplo.com/robots.txt';
const OPTIONS: PoliteOptions = {
  agentToken: 'SILBot',
  userAgent: 'SILBot/1.0',
  maxBytes: 1_000_000,
  accept: 'text/html',
  readableTypes: /text\/html/,
  deadlineMs: 300,
};
const html = { 'content-type': 'text/html' };

/** Corpo que entrega 1 byte a cada 20 ms, sem nunca terminar. */
const drip = (byte: number) =>
  new ReadableStream({
    async pull(controller) {
      await new Promise((resolve) => setTimeout(resolve, 20));
      controller.enqueue(new Uint8Array([byte]));
    },
  });

describe('politeFetchText', () => {
  let routes: Record<string, () => Response>;
  let fetchSpy: jest.SpyInstance;
  const calls = () => fetchSpy.mock.calls.map(([url]) => String(url));

  beforeEach(() => {
    jest.spyOn(egressDns, 'lookup').mockResolvedValue([{ address: '93.184.216.34' }]);
    // O transporte de URL do usuário (node:https) não existe em teste: os mocks de `fetch` continuam valendo.
    jest
      .spyOn(egressTransport, 'fetch')
      .mockImplementation((url, init) =>
        fetch(url, { ...init, redirect: 'manual' } as RequestInit),
      );
    routes = {
      [ROBOTS]: () => new Response('', { status: 404 }),
      [PAGE]: () => new Response('<p>ok</p>', { status: 200, headers: html }),
    };
    fetchSpy = jest.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const route = routes[String(input)];
      if (!route) throw new Error(`rota inesperada: ${String(input)}`);
      return route();
    });
  });

  afterEach(() => jest.restoreAllMocks());

  it('limite duro do transporte vira TOO_LARGE, não HTTP_ERROR', async () => {
    routes[PAGE] = () => {
      throw new ResponseTooLargeError();
    };
    await expect(politeFetchText(PAGE, OPTIONS)).resolves.toEqual({
      ok: false,
      reason: 'TOO_LARGE',
    });
  });

  it('lê a página quando tudo está em ordem', async () => {
    expect(await politeFetchText(PAGE, OPTIONS)).toEqual({ ok: true, body: '<p>ok</p>' });
  });

  it('redirect para o mesmo host em OUTRA porta: para, sem seguir', async () => {
    routes[PAGE] = () =>
      new Response(null, {
        status: 302,
        headers: { location: 'https://loja.exemplo.com:8443/p/1' },
      });
    expect(await politeFetchText(PAGE, OPTIONS)).toEqual({ ok: false, reason: 'HTTP_ERROR' });
    expect(calls().some((u) => u.includes(':8443'))).toBe(false);
  });

  it('prazo total: corpo que pinga 1 byte por vez é abortado (HTTP_ERROR) e não pendura', async () => {
    routes[PAGE] = () => new Response(drip(97), { status: 200, headers: html });
    const started = Date.now();
    expect(await politeFetchText(PAGE, OPTIONS)).toEqual({ ok: false, reason: 'HTTP_ERROR' });
    expect(Date.now() - started).toBeLessThan(2000);
  });

  it('prazo total vale também para o robots.txt lento', async () => {
    routes[ROBOTS] = () => new Response(drip(35), { status: 200 });
    const started = Date.now();
    const result = await politeFetchText(PAGE, OPTIONS);
    expect(result.ok).toBe(false);
    expect(Date.now() - started).toBeLessThan(2000);
  });
});
