import { BadRequestException } from '@nestjs/common';
import { EtsyProvider } from './etsy.provider';
import { JdUnionProvider } from './jd-union.provider';

describe('chave por usuário: Etsy e JD Union', () => {
  const fetchMock = jest.fn();
  beforeEach(() => {
    fetchMock.mockReset();
    global.fetch = fetchMock as unknown as typeof fetch;
  });

  it('Etsy sem credencial: 400 e nenhuma chamada de rede', async () => {
    await expect(
      new EtsyProvider().validateProductUrl('https://www.etsy.com/listing/123/x'),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('Etsy usa a apiKey do usuário no cabeçalho', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({
        title: 'T',
        price: { amount: 1000, divisor: 100, currency_code: 'USD' },
      }),
    });
    const out = await new EtsyProvider().validateProductUrl(
      'https://www.etsy.com/listing/123/x',
      JSON.stringify({ apiKey: 'user-key' }),
    );
    expect(out.price).toBe(10);
    expect(fetchMock.mock.calls[0][1].headers['x-api-key']).toBe('user-key');
  });

  it('JD sem credencial: 400 e nenhuma chamada de rede', async () => {
    await expect(
      new JdUnionProvider().validateProductUrl('https://item.jd.com/100.html'),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('JD assina com o appKey/appSecret do usuário', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({
        jd_union_open_goods_promotiongoodsinfo_query_responce: {
          queryResult: JSON.stringify({ code: 200, data: [{ skuName: 'P', price: 5 }] }),
        },
      }),
    });
    const cred = JSON.stringify({ appKey: 'K1', appSecret: 'S1', accessToken: 'AT', unionId: 'U' });
    const out = await new JdUnionProvider().validateProductUrl(
      'https://item.jd.com/100.html',
      cred,
    );
    expect(out.title).toBe('P');
    const url = String(fetchMock.mock.calls[0][0]);
    expect(url).toContain('app_key=K1');
    expect(url).toContain('access_token=AT');
    expect(url).not.toContain('S1');
  });
});
