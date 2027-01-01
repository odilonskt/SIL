import { Injectable, NotImplementedException } from '@nestjs/common';
import { AwinLinkBuilderService } from '../awin/awin-link-builder.service';
import { Marketplace } from '../../../../generated/prisma/client';
import {
  AffiliateLinkInput,
  AffiliateLinkResult,
  MarketplaceProvider,
  ProductData,
} from '../interfaces/marketplace-provider.interface';

/**
 * "Awin — outras lojas": em vez de um adapter por loja parceira da Awin (a
 * rede tem mais de 30 mil anunciantes no mundo — impossível, e sem sentido,
 * cadastrar um por um), esse provider genérico aceita qualquer
 * advertiserId que a própria conta Awin do usuário já tenha aprovado,
 * cobrindo qualquer parceiro dela sem precisar de um enum novo por loja.
 */
@Injectable()
export class AwinGenericProvider implements MarketplaceProvider {
  static readonly marketplace: Marketplace = 'AWIN_OUTRAS';

  constructor(private readonly awin: AwinLinkBuilderService) {}

  generateAffiliateLink({
    productUrl,
    affiliateTag,
    advertiserId,
  }: AffiliateLinkInput): Promise<AffiliateLinkResult> {
    return this.awin.generateLink(productUrl, affiliateTag, undefined, advertiserId);
  }

  async validateProductUrl(): Promise<ProductData> {
    throw new NotImplementedException(
      'A Awin não expõe consulta de dados de produto, só geração de link de afiliado',
    );
  }
}
