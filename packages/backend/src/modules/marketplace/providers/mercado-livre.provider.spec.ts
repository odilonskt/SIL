import { MercadoLivreProvider } from './mercado-livre.provider';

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
