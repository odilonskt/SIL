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
