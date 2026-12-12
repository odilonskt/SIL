import { egressDns } from '../../shared/http/egress-guard';
import { egressTransport } from '../../shared/http/safe-fetch';
import { FakeFilter, FakePolicy } from '../testing/in-memory';
import { HttpListingFetcher } from './http-listing.fetcher';

const PAGE = 'https://blog.exemplo.com/ofertas';
const html = (body: string) => ({ body, headers: { 'content-type': 'text/html; charset=utf-8' } });

describe('HttpListingFetcher (leitor educado de páginas de listagem)', () => {
  let routes: Record<string, () => Response>;
  let fetchSpy: jest.SpyInstance;
  let fetcher: HttpListingFetcher;

  const respond =
    (body: string | null, status = 200, headers: Record<string, string> = {}) =>
    () =>
      new Response(body, { status, headers });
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
      'https://blog.exemplo.com/robots.txt': respond('', 404),
      [PAGE]: respond(html('').body, 200, html('').headers),
    };
    fetchSpy = jest.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const route = routes[String(input)];
      if (!route) {
        throw new Error(`rota inesperada: ${String(input)}`);
      }
      return route();
    });
    fetcher = new HttpListingFetcher(
      { get: () => 'https://sil.app' } as never,
      new FakeFilter(),
      new FakePolicy(),
    );
  });

  afterEach(() => jest.restoreAllMocks());

  const page = (body: string, type = 'text/html') => respond(body, 200, { 'content-type': type });

  it('devolve só os links candidatos a oferta (loja ou encurtador), decodifica &amp; e descarta navegação', async () => {
    routes[PAGE] = page(`
      <a href="https://blog.exemplo.com/sobre">sobre</a>
      <a href="https://youtube.com/watch?v=1">vídeo</a>
      <a href="https://loja.com/p/1?a=1&amp;b=2">oferta 1</a>
      <a href="https://shope.ee/abc">oferta 2</a>`);
    expect(await fetcher.fetchLinks(PAGE, 10)).toEqual({
      ok: true,
      urls: ['https://loja.com/p/1?a=1&b=2', 'https://shope.ee/abc'],
    });
  });

  it('respeita o máximo de links candidatos', async () => {
    routes[PAGE] = page('https://loja.com/p/1 https://loja.com/p/2 https://loja.com/p/3');
    expect((await fetcher.fetchLinks(PAGE, 2)) as { urls: string[] }).toMatchObject({
      urls: ['https://loja.com/p/1', 'https://loja.com/p/2'],
    });
  });

  it('lê RSS, Atom e sitemap (qualquer texto com URLs absolutas)', async () => {
    routes[PAGE] = page(
      '<rss><item><link>https://loja.com/p/9</link></item></rss>',
      'application/rss+xml',
    );
    expect(await fetcher.fetchLinks(PAGE, 10)).toEqual({
      ok: true,
      urls: ['https://loja.com/p/9'],
    });
  });

  it('só pede o robots.txt e a página: nunca uma página de produto da loja', async () => {
    routes[PAGE] = page(
      '<a href="https://loja.com/p/1">x</a><a href="https://www.amazon.com.br/dp/B0X">y</a>',
    );
    await fetcher.fetchLinks(PAGE, 10);
    expect(calls()).toEqual(['https://blog.exemplo.com/robots.txt', PAGE]);
  });

  it('é identificado, não segue redirect sozinho e não manda cookie nem credencial', async () => {
    await fetcher.fetchLinks(PAGE, 10);
    for (const [, init] of fetchSpy.mock.calls) {
      expect(init.redirect).toBe('manual');
      expect(init.headers['User-Agent']).toBe('SILBot/1.0 (+https://sil.app)');
      expect(init.headers.Cookie).toBeUndefined();
      expect(init.headers.Authorization).toBeUndefined();
      expect(init.credentials).toBeUndefined();
    }
  });

  describe('robots.txt', () => {
    it('Disallow no caminho: não lê a página', async () => {
      routes['https://blog.exemplo.com/robots.txt'] = respond(
        'User-agent: *\nDisallow: /ofertas',
        200,
      );
      expect(await fetcher.fetchLinks(PAGE, 10)).toEqual({ ok: false, reason: 'ROBOTS_DISALLOW' });
      expect(calls()).toEqual(['https://blog.exemplo.com/robots.txt']);
    });

    it('regra específica para o nosso agente vale mais que o *', async () => {
      routes['https://blog.exemplo.com/robots.txt'] = respond(
        'User-agent: *\nDisallow: /\n\nUser-agent: SILBot\nDisallow: /privado',
        200,
      );
      expect((await fetcher.fetchLinks(PAGE, 10)).ok).toBe(true);
    });

    it('robots 403/429 é sinal de bloqueio: para (BLOCKED)', async () => {
      for (const status of [403, 429]) {
        routes['https://blog.exemplo.com/robots.txt'] = respond('', status);
        expect(await fetcher.fetchLinks(PAGE, 10)).toEqual({ ok: false, reason: 'BLOCKED' });
      }
    });

    it('robots com erro de servidor ou rede fora: não lê a página (conservador)', async () => {
      routes['https://blog.exemplo.com/robots.txt'] = respond('', 500);
      expect(await fetcher.fetchLinks(PAGE, 10)).toEqual({ ok: false, reason: 'ROBOTS_DISALLOW' });
      routes['https://blog.exemplo.com/robots.txt'] = () => {
        throw new Error('rede');
      };
      expect(await fetcher.fetchLinks(PAGE, 10)).toEqual({ ok: false, reason: 'ROBOTS_DISALLOW' });
    });
  });

  describe('bloqueio do site: PARA e nunca contorna', () => {
    it.each([403, 429, 503])('status %i vira BLOCKED', async (status) => {
      routes[PAGE] = respond('', status, { 'retry-after': '120' });
      expect(await fetcher.fetchLinks(PAGE, 10)).toEqual({ ok: false, reason: 'BLOCKED' });
    });

    it.each([404, 410, 500, 502])('status %i vira HTTP_ERROR (passageiro)', async (status) => {
      routes[PAGE] = respond('', status);
      expect(await fetcher.fetchLinks(PAGE, 10)).toEqual({ ok: false, reason: 'HTTP_ERROR' });
    });

    it.each([
      '<title>Just a moment...</title>',
      '<div class="g-recaptcha"></div> captcha',
      '<h1>Attention Required! | Cloudflare</h1> cf-chl-bypass',
      '<p>Verifique que você é humano</p>',
      '<p>Please verify you are human</p>',
    ])('desafio de CAPTCHA no corpo vira BLOCKED, sem extrair link: %s', async (challenge) => {
      routes[PAGE] = page(`${challenge} <a href="https://loja.com/p/1">x</a>`);
      expect(await fetcher.fetchLinks(PAGE, 10)).toEqual({ ok: false, reason: 'BLOCKED' });
    });

    it('não é HTML/texto (ex.: PDF, imagem): não lê', async () => {
      routes[PAGE] = respond('%PDF', 200, { 'content-type': 'application/pdf' });
      expect(await fetcher.fetchLinks(PAGE, 10)).toEqual({ ok: false, reason: 'HTTP_ERROR' });
    });

    it('resposta acima do teto de bytes: TOO_LARGE', async () => {
      fetcher = new HttpListingFetcher(
        { get: () => undefined } as never,
        new FakeFilter(),
        new FakePolicy({}, { maxBytes: 100 }),
      );
      routes[PAGE] = page('x'.repeat(500));
      expect(await fetcher.fetchLinks(PAGE, 10)).toEqual({ ok: false, reason: 'TOO_LARGE' });
    });
  });

  it('exceção no filtro de loja ou na extração vira HTTP_ERROR (não derruba o ciclo)', async () => {
    routes[PAGE] = page('https://loja.com/p/1');
    const filter = new FakeFilter();
    jest.spyOn(filter, 'isCandidate').mockImplementation(() => {
      throw new Error('quebrou');
    });
    fetcher = new HttpListingFetcher({ get: () => undefined } as never, filter, new FakePolicy());
    expect(await fetcher.fetchLinks(PAGE, 10)).toEqual({ ok: false, reason: 'HTTP_ERROR' });
  });

  describe('segurança de saída', () => {
    it('http (sem TLS) e credencial na URL: UNSAFE_URL, nenhuma requisição sai', async () => {
      expect(await fetcher.fetchLinks('http://blog.exemplo.com/ofertas', 10)).toEqual({
        ok: false,
        reason: 'UNSAFE_URL',
      });
      expect(await fetcher.fetchLinks('https://u:p@blog.exemplo.com/ofertas', 10)).toEqual({
        ok: false,
        reason: 'UNSAFE_URL',
      });
      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('host que resolve para IP interno ou metadados da nuvem: UNSAFE_URL, nenhuma requisição sai', async () => {
      jest.spyOn(egressDns, 'lookup').mockResolvedValue([{ address: '169.254.169.254' }]);
      expect(await fetcher.fetchLinks(PAGE, 10)).toEqual({ ok: false, reason: 'UNSAFE_URL' });
      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('segue redirect só dentro do mesmo site', async () => {
      routes[PAGE] = respond(null, 301, { location: '/ofertas/novo' });
      routes['https://blog.exemplo.com/ofertas/novo'] = page('https://loja.com/p/1');
      expect(await fetcher.fetchLinks(PAGE, 10)).toEqual({
        ok: true,
        urls: ['https://loja.com/p/1'],
      });
    });

    it('redirect para OUTRO site: para (HTTP_ERROR), sem seguir', async () => {
      routes[PAGE] = respond(null, 302, { location: 'https://outro-site.com/x' });
      expect(await fetcher.fetchLinks(PAGE, 10)).toEqual({ ok: false, reason: 'HTTP_ERROR' });
      expect(calls()).not.toContain('https://outro-site.com/x');
    });

    it('laço de redirects: para depois de 3 saltos', async () => {
      routes[PAGE] = respond(null, 302, { location: PAGE });
      expect(await fetcher.fetchLinks(PAGE, 10)).toEqual({ ok: false, reason: 'HTTP_ERROR' });
      expect(calls().filter((u) => u === PAGE).length).toBeLessThanOrEqual(4);
    });
  });
});
