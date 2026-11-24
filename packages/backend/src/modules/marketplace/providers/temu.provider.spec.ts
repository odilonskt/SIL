import { BadRequestException, NotImplementedException } from '@nestjs/common';
import { AwinLinkBuilderService } from '../awin/awin-link-builder.service';
import { TemuProvider } from './temu.provider';

describe('TemuProvider', () => {
  const credentialJson = JSON.stringify({
    apiToken: 'token',
    publisherId: '123',
    advertiserId: '456',
  });

  function makeProvider(awin: AwinLinkBuilderService): TemuProvider {
    return new TemuProvider(awin);
  }

  it('declara TEMU como marketplace estático', () => {
    expect(TemuProvider.marketplace).toBe('TEMU');
  });

  it('acceptsTargetUrl aceita temu.com e subdomínios', () => {
    const provider = makeProvider({} as AwinLinkBuilderService);

    expect(provider.acceptsTargetUrl(new URL('https://temu.com/produto'))).toBe(true);
    expect(provider.acceptsTargetUrl(new URL('https://www.temu.com/produto'))).toBe(true);
  });

  it('acceptsTargetUrl recusa host diferente, incluindo tentativa de imitação de domínio', () => {
    const provider = makeProvider({} as AwinLinkBuilderService);

    expect(provider.acceptsTargetUrl(new URL('https://nottemu.com/produto'))).toBe(false);
    expect(provider.acceptsTargetUrl(new URL('https://temu.com.evil.com/produto'))).toBe(false);
    expect(provider.acceptsTargetUrl(new URL('https://evil-temu.com/produto'))).toBe(false);
  });

  it('generateAffiliateLink delega pra AwinLinkBuilderService com o hostPattern do Temu', async () => {
    const generateLink = jest.fn().mockResolvedValue({ generatedUrl: 'https://awin.example/go' });
    const provider = makeProvider({ generateLink } as unknown as AwinLinkBuilderService);

    const result = await provider.generateAffiliateLink({
      productUrl: 'https://temu.com/produto',
      affiliateTag: credentialJson,
    });

    expect(result).toEqual({ generatedUrl: 'https://awin.example/go' });
    expect(generateLink).toHaveBeenCalledWith(
      'https://temu.com/produto',
      credentialJson,
      /(^|\.)temu\.com$/,
    );
  });

  it('generateAffiliateLink propaga a recusa da Awin pra URL de outro domínio', async () => {
    const real = new AwinLinkBuilderService();
    const provider = makeProvider(real);

    await expect(
      provider.generateAffiliateLink({
        productUrl: 'https://outraloja.com/produto',
        affiliateTag: credentialJson,
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('generateAffiliateLink recusa texto que não é URL', async () => {
    const real = new AwinLinkBuilderService();
    const provider = makeProvider(real);

    await expect(
      provider.generateAffiliateLink({
        productUrl: 'não é uma url',
        affiliateTag: credentialJson,
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('validateProductUrl lança NotImplementedException (Awin não expõe dados de produto)', async () => {
    const provider = makeProvider({} as AwinLinkBuilderService);

    await expect(provider.validateProductUrl()).rejects.toThrow(NotImplementedException);
  });
});
