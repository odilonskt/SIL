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
export class LookfantasticProvider implements MarketplaceProvider {
  static readonly marketplace: Marketplace = 'LOOKFANTASTIC';

  private readonly hostPattern = /(^|\.)lookfantastic\.com$/;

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
