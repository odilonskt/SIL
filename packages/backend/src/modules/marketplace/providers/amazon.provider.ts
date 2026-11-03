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
    url.searchParams.set('tag', affiliateTag);

    return { generatedUrl: url.toString() };
  }

  async validateProductUrl(productUrl: string): Promise<ProductData> {
    this.parseUrl(productUrl);

    // A Amazon não expõe dados de produto publicamente sem a Product
    // Advertising API (PA-API), que exige credenciais de parceiro
    // aprovado e assinatura AWS Signature V4. Não fazemos scraping como
    // substituto — registramos a limitação em vez de contornar a proteção.
    throw new NotImplementedException(
      'Validação de produtos da Amazon requer credenciais da Product Advertising API (PA-API), ainda não configuradas nesta conta',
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
