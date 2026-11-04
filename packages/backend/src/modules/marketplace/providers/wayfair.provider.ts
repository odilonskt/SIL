import { Injectable, NotImplementedException } from '@nestjs/common';
import { AwinLinkBuilderService } from '../awin/awin-link-builder.service';
import { Marketplace } from '../../../../generated/prisma/client';
import {
  AffiliateLinkInput,
  AffiliateLinkResult,
  MarketplaceProvider,
  ProductData,
} from '../interfaces/marketplace-provider.interface';

@Injectable()
export class WayfairProvider implements MarketplaceProvider {
  static readonly marketplace: Marketplace = 'WAYFAIR';

  private readonly hostPattern = /(^|\.)wayfair\.(com|co\.uk|de|ca)$/;

  acceptsTargetUrl(url: URL): boolean {
    return this.hostPattern.test(url.hostname);
  }

  constructor(private readonly awin: AwinLinkBuilderService) {}

  generateAffiliateLink({
    productUrl,
    affiliateTag,
  }: AffiliateLinkInput): Promise<AffiliateLinkResult> {
    return this.awin.generateLink(productUrl, affiliateTag, this.hostPattern);
  }

  async validateProductUrl(): Promise<ProductData> {
    throw new NotImplementedException(
      'A Awin não expõe consulta de dados de produto, só geração de link de afiliado',
    );
  }
}
