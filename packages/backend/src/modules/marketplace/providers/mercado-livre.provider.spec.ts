import { ServiceUnavailableException } from '@nestjs/common';
import { fetchWithTimeout } from '../../shared/http/fetch-with-timeout';
import { MercadoLivreProvider } from './mercado-livre.provider';

jest.mock('../../shared/http/fetch-with-timeout');

describe('MercadoLivreProvider.validateProductUrl', () => {
  it('403 sem token: diz que a prévia exige token de aplicativo, em vez de "não encontrado"', async () => {
    (fetchWithTimeout as jest.Mock).mockResolvedValue({ ok: false, status: 403 } as Response);

    await expect(
      new MercadoLivreProvider().validateProductUrl(
        'https://produto.mercadolivre.com.br/MLB-123456789-x',
      ),
    ).rejects.toThrow(ServiceUnavailableException);
  });

  const json = (body: unknown) => ({ ok: true, status: 200, json: async () => body }) as Response;
  const cred = JSON.stringify({ tag: 'afil', clientId: 'id', clientSecret: 'sec' });
  const ITEM = 'https://produto.mercadolivre.com.br/MLB-123456789-x';

  it('sem chave do app (tag crua legada), não pede token e não manda Authorization', async () => {
    const fetchMock = fetchWithTimeout as jest.Mock;
    fetchMock.mockReset().mockResolvedValue({ ok: false, status: 403 } as Response);
    await expect(
      new MercadoLivreProvider().validateProductUrl(ITEM, 'afil-legada'),
    ).rejects.toThrow(ServiceUnavailableException);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][1]).toEqual({ headers: {} });
  });

  it('com o app do usuário, pede token uma vez, reaproveita e manda Bearer', async () => {
    const fetchMock = fetchWithTimeout as jest.Mock;
    fetchMock.mockReset().mockImplementation(async (url: string) => {
      if (url.endsWith('/oauth/token')) return json({ access_token: 'tok', expires_in: 21600 });
      if (url.endsWith('/description')) return json({ plain_text: 'desc' });
      return json({
        title: 'Mouse',
        price: 10,
        original_price: null,
        currency_id: 'BRL',
        thumbnail: 'i',
        status: 'active',
      });
    });
    const provider = new MercadoLivreProvider();

    const out = await provider.validateProductUrl(ITEM, cred);
    await provider.validateProductUrl(ITEM, cred);

    expect(out.title).toBe('Mouse');
    const urls = fetchMock.mock.calls.map((c) => c[0] as string);
    expect(urls.filter((u) => u.endsWith('/oauth/token'))).toHaveLength(1);
    const itemCall = fetchMock.mock.calls.find((c) =>
      (c[0] as string).includes('/items/MLB123456789'),
    );
    expect(itemCall?.[1]).toEqual({ headers: { authorization: 'Bearer tok' } });
  });

  it('falha ao obter token: cai no aviso de token, sem derrubar nem vazar o segredo', async () => {
    const fetchMock = fetchWithTimeout as jest.Mock;
    fetchMock
      .mockReset()
      .mockImplementation(async (url: string) =>
        url.endsWith('/oauth/token')
          ? ({ ok: false, status: 400 } as Response)
          : ({ ok: false, status: 403 } as Response),
      );
    await expect(new MercadoLivreProvider().validateProductUrl(ITEM, cred)).rejects.toThrow(
      ServiceUnavailableException,
    );
  });

  it('o link usa só a tag, venha a credencial em JSON ou crua', async () => {
    const p = new MercadoLivreProvider();
    const gen = (affiliateTag: string) =>
      p
        .generateAffiliateLink({ productUrl: ITEM, affiliateTag })
        .then((r) => new URL(r.generatedUrl));
    expect((await gen(cred)).searchParams.get('matt_word')).toBe('afil');
    expect((await gen('afil2')).searchParams.get('matt_word')).toBe('afil2');
    expect((await gen('{"tag":"afil3"}')).searchParams.get('matt_word')).toBe('afil3');
  });

  it('página de catálogo (/p/MLB...): diz que ainda não há prévia, sem chamar a API', async () => {
    const fetchMock = fetchWithTimeout as jest.Mock;
    fetchMock.mockReset();
    await expect(
      new MercadoLivreProvider().validateProductUrl(
        'https://www.mercadolivre.com.br/mouse-sem-fio/p/MLB80697264#x=1',
      ),
    ).rejects.toThrow('catálogo');
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('MercadoLivreProvider.acceptsTargetUrl', () => {
  const provider = new MercadoLivreProvider();
  const accepts = (host: string) =>
    provider.acceptsTargetUrl(new URL(`https://${host}/MLB-123456789`));

  it.each([
    'www.mercadolivre.com.br',
    'produto.mercadolivre.com.br',
    'mercadolivre.com.br',
    'articulo.mercadolibre.com.ar',
    'www.mercadolibre.com.mx',
    'mercadolibre.com.co',
    'mercadolibre.com',
  ])('aceita %s', (host) => {
    expect(accepts(host)).toBe(true);
  });

  it.each([
    'mercadolibre.com.xyz',
    'mercadolibre.com.evil.com',
    'mercadolibre.com.br.evil.com',
    'evilmercadolibre.com.ar',
    'mercadolivre.com.br.evil.com',
    'mercadolibre.com.tk',
  ])('recusa %s', (host) => {
    expect(accepts(host)).toBe(false);
  });

  it('generateAffiliateLink recusa host de atacante parecido', async () => {
    await expect(
      provider.generateAffiliateLink({
        productUrl: 'https://mercadolibre.com.xyz/MLB-123456789',
        affiliateTag: 'tag',
      }),
    ).rejects.toThrow('não é do Mercado Livre');
  });
});
