import { BadRequestException, Injectable, NotImplementedException } from '@nestjs/common';
import { Marketplace } from '../../../../generated/prisma/client';
import {
  AffiliateLinkInput,
  AffiliateLinkResult,
  MarketplaceProvider,
  ProductData,
} from '../interfaces/marketplace-provider.interface';

@Injectable()
export class AmazonProvider implements MarketplaceProvider {
  static readonly marketplace: Marketplace = 'AMAZON';

  // .com.au (Oceania) e .com.mx (América do Norte/Central) usam o mesmo
  // programa Amazon Associates e o mesmo parâmetro de tag oficial dos
  // domínios já cobertos abaixo — não é uma integração nova, só mais
  // domínios do mesmo mecanismo.
  private readonly hostPattern =
    /(^|\.)amazon\.(com|com\.br|com\.mx|com\.au|co\.uk|de|es|fr|it|ca|co\.jp)$/;

  acceptsTargetUrl(url: URL): boolean {
    return this.hostPattern.test(url.hostname);
  }

  async generateAffiliateLink({
    productUrl,
    affiliateTag,
  }: AffiliateLinkInput): Promise<AffiliateLinkResult> {
    const url = this.parseUrl(productUrl);

    // Programa Amazon Associates: a tag de afiliado é acrescentada como
    // parâmetro de rastreio oficial da própria Amazon, sem precisar de
    // credenciais de API.
    // Página de produto vira /dp/ASIN: some o rastreio da recomendação onde o link foi copiado
    // (pd_rd_*, pf_rd_*, ref_, content-id), que não é do afiliado. Outras páginas (busca, lista) mantêm a URL.
    const asin = /\/(?:dp|gp\/product)\/([A-Z0-9]{10})(?:[/?]|$)/i.exec(url.pathname)?.[1];
    if (asin) {
      url.pathname = `/dp/${asin.toUpperCase()}`;
      url.search = '';
      url.hash = '';
    }
    url.searchParams.set('tag', affiliateTag);

    return { generatedUrl: url.toString() };
  }

  async validateProductUrl(productUrl: string): Promise<ProductData> {
    this.parseUrl(productUrl);

    // A Amazon só permite exibir preço e disponibilidade obtidos pela API oficial de
    // produtos (Requisitos do Programa, cl. 2(b)). A PA-API 5 está sendo substituída
    // pela Creators API, que pede vendas qualificadas recentes e inscrição no programa.
    // Não fazemos scraping como substituto — registramos a limitação em vez de contornar.
    throw new NotImplementedException(
      'A prévia de produtos da Amazon ainda não está disponível: depende da API oficial de produtos da Amazon, que exige conta de afiliado aprovada. O link de afiliado continua sendo gerado normalmente',
    );
  }

  private parseUrl(rawUrl: string): URL {
    let url: URL;
    try {
      url = new URL(rawUrl);
    } catch {
      throw new BadRequestException('URL de produto inválida');
    }
    if (!this.hostPattern.test(url.hostname)) {
      throw new BadRequestException('A URL informada não é da Amazon');
    }
    return url;
  }
}
