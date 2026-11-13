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
export class TemuProvider implements MarketplaceProvider {
  static readonly marketplace: Marketplace = 'TEMU';

  // Só temu.com — domínios regionais (ex.: temu.com.br) não são cobertos
  // até confirmação com uma URL real do Temu BR na conta Awin (ver
  // openspec/changes/adicionar-temu-awin/design.md).
  private readonly hostPattern = /(^|\.)temu\.com$/;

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
