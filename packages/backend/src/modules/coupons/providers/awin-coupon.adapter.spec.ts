import { AwinCouponAdapter, AWIN_PAGE_SIZE } from './awin-coupon.adapter';
import { CouponProviderError } from './coupon-provider.adapter';

const credential = JSON.stringify({ apiToken: 'token-secreto', publisherId: '123' });

const promotion = {
  promotionId: 1,
  type: 'promotion',
  advertiser: { id: 9, name: 'Loja', joined: true },
  title: 'Semana  do\nconsumidor',
  description: 'd',
  terms: 't',
  startDate: '2026-05-01T00:00:00.000',
  endDate: '2026-07-01T00:00:00.000',
  url: 'https://www.loja.com.br/ofertas',
  urlTracking: 'https://www.awin1.com/cread.php?awinaffid=123',
};
const voucher = {
  ...promotion,
  promotionId: 2,
  type: 'voucher',
  voucher: { code: 'OFF10', exclusive: false, attributable: false },
};

describe('AwinCouponAdapter', () => {
  const adapter = new AwinCouponAdapter({} as never);
  let fetchMock: jest.SpyInstance;

  const answer = (body: unknown, status = 200) =>
    fetchMock.mockResolvedValue(new Response(JSON.stringify(body), { status }));

  beforeEach(() => {
    fetchMock = jest.spyOn(global, 'fetch');
  });
  afterEach(() => fetchMock.mockRestore());

  it('manda o token só no header e pede só programas em que a conta entrou', async () => {
    answer({ data: [] });
    await adapter.fetchCoupons(credential, 2);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://api.awin.com/publisher/123/promotions');
    expect(init.headers).toMatchObject({ Authorization: 'Bearer token-secreto' });
    expect(JSON.parse(init.body)).toEqual({
      filters: { membership: 'joined', status: 'active', type: 'all' },
      pagination: { page: 2, pageSize: AWIN_PAGE_SIZE },
    });
  });

  it('normaliza sem inventar desconto e sem guardar o link rastreado da conta', () => {
    expect(adapter.normalizeCoupon(voucher)).toEqual({
      externalId: '2',
      advertiserId: '9',
      storeName: 'Loja',
      title: 'Semana do consumidor',
      description: 'd',
      terms: 't',
      code: 'OFF10',
      url: 'https://www.loja.com.br/ofertas',
      startsAt: new Date('2026-05-01T00:00:00Z'),
      expiresAt: new Date('2026-07-01T00:00:00Z'),
    });
    expect(adapter.normalizeCoupon(promotion)?.code).toBeNull();
  });

  it.each([
    ['exclusivo', { voucher: { code: 'X', exclusive: true } }],
    ['atribuído à conta', { voucher: { code: 'X', attributable: 'yes' } }],
    ['código oculto', { voucher: { code: null } }],
    ['código com endereço', { voucher: { code: 'site.com/x' } }],
    ['sem programa', { advertiser: { joined: false } }],
    ['sem o anunciante', { advertiser: { name: 'Loja' } }],
    ['endereço http', { url: 'http://www.loja.com.br' }],
    ['sem validade', { endDate: undefined }],
    ['validade invertida', { endDate: '2026-04-01T00:00:00.000' }],
    ['sem título', { title: ' ' }],
    ['sem id', { promotionId: undefined }],
  ])('descarta: %s', (_, patch) => {
    expect(adapter.normalizeCoupon({ ...voucher, ...patch })).toBeNull();
  });

  it('aceita lista pura e conta os descartados em `received`', async () => {
    answer([promotion, { type: 'outra' }]);
    await expect(adapter.fetchCoupons(credential, 1)).resolves.toMatchObject({
      received: 2,
      hasMore: false,
      coupons: [{ externalId: '1' }],
    });
  });

  it.each([
    [{ items: [] }, 200, 'formato não reconhecido'],
    [{}, 401, 'recusou'],
    [{}, 429, 'Limite'],
    [{ error: 'token-secreto' }, 500, 'respondeu 500'],
  ])('falha com mensagem segura (%j, %i)', async (body, status, message) => {
    answer(body, status);
    const error = await adapter.fetchCoupons(credential, 1).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(CouponProviderError);
    expect((error as Error).message).toContain(message);
    expect((error as Error).message).not.toContain('token-secreto');
  });

  it.each(['nao-json', '{}', JSON.stringify({ apiToken: 't', publisherId: '1/../2' })])(
    'não chama a rede com credencial inválida (%s)',
    async (bad) => {
      await expect(adapter.fetchCoupons(bad, 1)).rejects.toThrow('Credencial da Awin incompleta');
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );
});
