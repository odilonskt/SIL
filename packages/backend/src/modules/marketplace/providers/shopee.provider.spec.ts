import { BadRequestException, HttpException, InternalServerErrorException } from '@nestjs/common';
import { fetchWithTimeout } from '../../shared/http/fetch-with-timeout';
import { ShopeeProvider } from './shopee.provider';

jest.mock('../../shared/http/fetch-with-timeout');

const fetchMock = fetchWithTimeout as jest.MockedFunction<typeof fetchWithTimeout>;

const respond = (status: number, body: unknown = {}) =>
  fetchMock.mockResolvedValue({
    ok: status >= 200 && status < 300,
    status,
    json: () => Promise.resolve(body),
  } as Response);

const node = (over: Record<string, unknown> = {}) => ({
  itemId: 1,
  productName: 'Fone',
  price: '100.00',
  priceDiscountRate: 25,
  imageUrl: 'https://img.test/1.jpg',
  offerLink: 'https://s.shopee.com.br/abc',
  ...over,
});

const searchBody = (nodes: unknown[], hasNextPage = false) => ({
  data: { productOfferV2: { nodes, pageInfo: { page: 1, hasNextPage } } },
});

/** Chaves do usuário (Credenciais): o provider as recebe a cada chamada, não do env. */
function build(credential: Record<string, string> = { appId: 'app-id', secret: 'secret-value' }) {
  const provider = new ShopeeProvider();
  const raw = JSON.stringify(credential);
  return {
    searchOffers: (filter: Parameters<ShopeeProvider['searchOffers']>[0]) =>
      provider.searchOffers(filter, raw),
    generateAffiliateLink: (input: Parameters<ShopeeProvider['generateAffiliateLink']>[0]) =>
      provider.generateAffiliateLink({ ...input, affiliateTag: raw }),
  };
}

/** Corpo JSON enviado na última chamada à API. */
const sent = () =>
  JSON.parse(fetchMock.mock.calls.at(-1)![1]!.body as string) as {
    query: string;
    variables?: Record<string, unknown>;
  };

describe('ShopeeProvider.searchOffers (#479)', () => {
  beforeEach(() => fetchMock.mockReset());

  it('devolve ofertas com preço, desconto, preço anterior derivado e priceCheckedAt', async () => {
    respond(200, searchBody([node()], true));
    const before = Date.now();

    const page = await build().searchOffers({ keyword: 'fone' });

    expect(page.hasNextPage).toBe(true);
    expect(page.offers).toHaveLength(1);
    expect(page.offers[0]).toMatchObject({
      externalId: '1',
      title: 'Fone',
      price: 100,
      discountPercent: 25,
      originalPrice: 133.33,
      offerLink: 'https://s.shopee.com.br/abc',
    });
    expect(page.offers[0].priceCheckedAt.getTime()).toBeGreaterThanOrEqual(before);
  });

  it('filtra por faixa de preço e desconto mínimo (a API não aceita esses argumentos)', async () => {
    respond(
      200,
      searchBody([
        node({ itemId: 1, price: '250', priceDiscountRate: 30 }), // passa
        node({ itemId: 2, price: '350', priceDiscountRate: 40 }), // acima de R$ 300
        node({ itemId: 3, price: '200', priceDiscountRate: 10 }), // desconto < 20
        node({ itemId: 4, price: '200', priceDiscountRate: 0 }), // sem desconto informado
      ]),
    );

    const page = await build().searchOffers({
      keyword: 'eletrônicos',
      maxPrice: 300,
      minDiscountPercent: 20,
    });

    expect(page.offers.map((o) => o.externalId)).toEqual(['1']);
  });

  it('sem desconto informado não inventa preço anterior (BR-CONT-001)', async () => {
    respond(200, searchBody([node({ priceDiscountRate: 0 })]));

    const [offer] = (await build().searchOffers({ keyword: 'x' })).offers;

    expect(offer.discountPercent).toBeUndefined();
    expect(offer.originalPrice).toBeUndefined();
  });

  it('descarta item sem preço válido ou sem link', async () => {
    respond(
      200,
      searchBody([node({ price: 'abc' }), node({ price: '0' }), node({ offerLink: '' })]),
    );

    expect((await build().searchOffers({ keyword: 'x' })).offers).toEqual([]);
  });

  it('resposta vazia: página sem ofertas', async () => {
    respond(200, searchBody([]));

    await expect(build().searchOffers({ keyword: 'x' })).resolves.toMatchObject({
      offers: [],
      hasNextPage: false,
    });
  });

  it('palavra-chave vai por variável, nunca na query (sem injeção de GraphQL)', async () => {
    respond(200, searchBody([]));
    const keyword = 'fone") { evil } #';

    await build().searchOffers({ keyword, page: 2, limit: 500 });

    const body = sent();
    expect(body.query).not.toContain('evil');
    expect(body.variables).toEqual({ keyword, page: 2, limit: 50 });
  });

  it('palavra-chave em branco: 400 sem chamar a API', async () => {
    await expect(build().searchOffers({ keyword: '   ' })).rejects.toThrow(BadRequestException);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('429 da API: erro 429 para o chamador registrar o motivo e tentar no próximo ciclo', async () => {
    respond(429);

    const error = await build()
      .searchOffers({ keyword: 'x' })
      .catch((e: unknown) => e);

    expect(error).toBeInstanceOf(HttpException);
    expect((error as HttpException).getStatus()).toBe(429);
  });

  it('código 10030 (HTTP 200): vira 429 com o limite de 2000 por hora', async () => {
    respond(200, { errors: [{ message: 'too many', extensions: { code: 10030 } }] });

    const error = await build()
      .searchOffers({ keyword: 'x' })
      .catch((e: unknown) => e);

    expect(error).toBeInstanceOf(HttpException);
    expect((error as HttpException).getStatus()).toBe(429);
    expect((error as Error).message).toMatch(/2000 por hora/);
  });

  it('código 10020 (HTTP 200): assinatura recusada, sem vazar o segredo', async () => {
    respond(200, { errors: [{ message: 'sig', extensions: { code: 10020 } }] });

    const error = await build()
      .searchOffers({ keyword: 'x' })
      .catch((e: unknown) => e);

    expect(error).toBeInstanceOf(BadRequestException);
    expect((error as Error).message).toMatch(/assinatura/);
    expect((error as Error).message).not.toMatch(/secret-value/);
  });

  it('credencial inválida (401): erro genérico, sem vazar segredo', async () => {
    respond(401);

    const error = await build()
      .searchOffers({ keyword: 'x' })
      .catch((e: unknown) => e);

    expect(error).toBeInstanceOf(InternalServerErrorException);
    expect((error as Error).message).not.toMatch(/secret-value|app-id/);
  });

  it('sem as chaves do usuário: erro claro, sem chamar a API', async () => {
    const provider = build({});

    await expect(provider.searchOffers({ keyword: 'x' })).rejects.toThrow(BadRequestException);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('assina a requisição sem expor o segredo no cabeçalho', async () => {
    respond(200, searchBody([]));

    await build().searchOffers({ keyword: 'x' });

    const headers = fetchMock.mock.calls[0][1]!.headers as Record<string, string>;
    expect(headers.Authorization).toMatch(/^SHA256 Credential=app-id, Signature=[0-9a-f]{64}/);
    expect(headers.Authorization).not.toContain('secret-value');
  });
});

describe('ShopeeProvider.generateAffiliateLink com sub-ID (#479)', () => {
  const URL_OK = 'https://shopee.com.br/Fone-i.1.2';
  beforeEach(() => fetchMock.mockReset());

  it('dois alvos do mesmo post geram chamadas com sub-IDs diferentes', async () => {
    respond(200, { data: { generateShortLink: { shortLink: 'https://s.shopee.com.br/x' } } });
    const provider = build();

    await provider.generateAffiliateLink({
      productUrl: URL_OK,
      affiliateTag: '',
      subIds: ['target-aaa'],
    });
    const first = sent().variables;
    await provider.generateAffiliateLink({
      productUrl: URL_OK,
      affiliateTag: '',
      subIds: ['target-bbb'],
    });
    const second = sent().variables;

    expect(first).toEqual({ originUrl: URL_OK, subIds: ['target-aaa'] });
    expect(second).toEqual({ originUrl: URL_OK, subIds: ['target-bbb'] });
  });

  it('sem sub-ID o link sai como antes', async () => {
    respond(200, { data: { generateShortLink: { shortLink: 'https://s.shopee.com.br/x' } } });

    const result = await build().generateAffiliateLink({ productUrl: URL_OK, affiliateTag: '' });

    expect(result.generatedUrl).toBe('https://s.shopee.com.br/x');
    expect(sent().variables?.subIds).toBeUndefined();
  });

  it.each([[['a"b']], [['com espaço']], [['']], [['1', '2', '3', '4', '5', '6']]])(
    'sub-ID inválido %j: 400 sem chamar a API',
    async (subIds) => {
      await expect(
        build().generateAffiliateLink({ productUrl: URL_OK, affiliateTag: '', subIds }),
      ).rejects.toThrow(BadRequestException);
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );
});
