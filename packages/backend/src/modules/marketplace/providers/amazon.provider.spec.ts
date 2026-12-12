import { BadRequestException } from '@nestjs/common';
import { AmazonProvider } from './amazon.provider';

describe('AmazonProvider.generateAffiliateLink', () => {
  const provider = new AmazonProvider();
  const gen = (productUrl: string) =>
    provider.generateAffiliateLink({ productUrl, affiliateTag: 'meutag-20' });

  it('reduz a página de produto copiada da recomendação para /dp/ASIN?tag=', async () => {
    const out = await gen(
      'https://www.amazon.com.br/Echo-Dot-4%C2%AA-gera%C3%A7%C3%A3o-Cor-Azul/dp/B09B8QFYZ2?pd_rd_w=CLwbm&content-id=amzn1.sym.74b38214&pf_rd_p=74b38214&pf_rd_r=S7GMX3TZBHZWJ77ER11C&pd_rd_i=B09B8QFYZ2&ref_=pd_hp_d_r_btf_unk_B09B8QFYZ2',
    );
    expect(out.generatedUrl).toBe('https://www.amazon.com.br/dp/B09B8QFYZ2?tag=meutag-20');
  });

  it('troca a tag de outro afiliado pela do usuário', async () => {
    const out = await gen('https://www.amazon.com.br/gp/product/b09b8qfyz2?tag=outro-20');
    expect(out.generatedUrl).toBe('https://www.amazon.com.br/dp/B09B8QFYZ2?tag=meutag-20');
  });

  it('mantém a URL de páginas que não são de produto (ex.: busca)', async () => {
    const out = await gen('https://www.amazon.com.br/s?k=echo+dot');
    expect(out.generatedUrl).toBe('https://www.amazon.com.br/s?k=echo+dot&tag=meutag-20');
  });

  it('recusa host que não é da Amazon', async () => {
    await expect(gen('https://amazon.com.br.evil.com/dp/B09B8QFYZ2')).rejects.toThrow(
      BadRequestException,
    );
  });
});
