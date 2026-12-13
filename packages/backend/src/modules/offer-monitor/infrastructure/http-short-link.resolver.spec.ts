import { egressDns } from '../../shared/http/egress-guard';
import { egressTransport } from '../../shared/http/safe-fetch';
import { HttpShortLinkResolver } from './http-short-link.resolver';

describe('HttpShortLinkResolver (descobre a loja sem baixar a página dela)', () => {
  let fetchSpy: jest.SpyInstance;
  let redirects: Record<string, string>;
  const registry = { detect: (url: URL) => (/amazon|shopee/.test(url.hostname) ? 'STORE' : null) };
  const resolver = () => new HttpShortLinkResolver(registry as never);

  beforeEach(() => {
    jest.spyOn(egressDns, 'lookup').mockResolvedValue([{ address: '93.184.216.34' }]);
    // O transporte de URL do usuário (node:https) não existe em teste: os mocks de `fetch` continuam valendo.
    jest
      .spyOn(egressTransport, 'fetch')
      .mockImplementation((url, init) =>
        fetch(url, { ...init, redirect: 'manual' } as RequestInit),
      );
    redirects = {};
    fetchSpy = jest.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const location = redirects[String(input)];
      return location
        ? new Response(null, { status: 302, headers: { location } })
        : new Response('ok', { status: 200 });
    });
  });
  afterEach(() => jest.restoreAllMocks());

  it('para quando o destino é uma loja suportada e NÃO requisita a página da loja', async () => {
    redirects['https://amzn.to/abc'] = 'https://www.amazon.com.br/dp/B0X?tag=x';
    expect(await resolver().resolve('https://amzn.to/abc')).toBe(
      'https://www.amazon.com.br/dp/B0X?tag=x',
    );
    expect(fetchSpy.mock.calls.map(([u]) => String(u))).toEqual(['https://amzn.to/abc']);
  });

  it('segue encurtador atrás de encurtador até a loja', async () => {
    redirects['https://bit.ly/1'] = 'https://tinyurl.com/2';
    redirects['https://tinyurl.com/2'] = 'https://shopee.com.br/produto-i.1.2';
    expect(await resolver().resolve('https://bit.ly/1')).toBe(
      'https://shopee.com.br/produto-i.1.2',
    );
  });

  it('link sem redirect, destino que não é loja ou erro: null', async () => {
    expect(await resolver().resolve('https://bit.ly/sem-redirect')).toBeNull();
    redirects['https://bit.ly/x'] = 'https://site-qualquer.com/pagina';
    expect(await resolver().resolve('https://bit.ly/x')).toBeNull();
  });

  it('no máximo 3 saltos', async () => {
    redirects['https://bit.ly/a'] = 'https://bit.ly/b';
    redirects['https://bit.ly/b'] = 'https://bit.ly/c';
    redirects['https://bit.ly/c'] = 'https://bit.ly/d';
    redirects['https://bit.ly/d'] = 'https://www.amazon.com.br/dp/X';
    expect(await resolver().resolve('https://bit.ly/a')).toBeNull();
    expect(fetchSpy.mock.calls.length).toBeLessThanOrEqual(3);
  });

  it('cada salto passa pelo egress-guard: destino interno ou http vira null, sem requisição extra', async () => {
    redirects['https://bit.ly/ssrf'] = 'https://interno.exemplo.com/admin';
    jest
      .spyOn(egressDns, 'lookup')
      .mockImplementation(async (host) =>
        host === 'interno.exemplo.com' ? [{ address: '10.0.0.5' }] : [{ address: '93.184.216.34' }],
      );
    expect(await resolver().resolve('https://bit.ly/ssrf')).toBeNull();
    expect(fetchSpy.mock.calls.map(([u]) => String(u))).toEqual(['https://bit.ly/ssrf']);
    expect(await resolver().resolve('http://bit.ly/x')).toBeNull();
  });

  it('é identificado e não segue redirect sozinho', async () => {
    redirects['https://amzn.to/abc'] = 'https://www.amazon.com.br/dp/B0X';
    await resolver().resolve('https://amzn.to/abc');
    expect(fetchSpy.mock.calls[0]![1]).toMatchObject({
      redirect: 'manual',
      headers: { 'User-Agent': 'SILBot/1.0' },
    });
  });
});
