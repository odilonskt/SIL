import { BadRequestException, Injectable, InternalServerErrorException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Marketplace } from '../../../../generated/prisma/client';
import { fetchWithTimeout } from '../../shared/http/fetch-with-timeout';
import {
  AffiliateLinkInput,
  AffiliateLinkResult,
  MarketplaceProvider,
  ProductData,
} from '../interfaces/marketplace-provider.interface';

const HYBRID_GATEWAY_URL = 'https://hb.afl.rakuten.co.jp/hgc';
const ITEM_SEARCH_URL = 'https://app.rakuten.co.jp/services/api/IchibaItem/Search/20220601';

interface RakutenItemSearchResponse {
  Items?: { Item: RakutenItem }[];
  error?: string;
  error_description?: string;
}

interface RakutenItem {
  itemName: string;
  itemPrice: number;
  mediumImageUrls?: { imageUrl: string }[];
}

@Injectable()
export class RakutenProvider implements MarketplaceProvider {
  static readonly marketplace: Marketplace = 'RAKUTEN';

  private readonly hostPattern = /(^|\.)rakuten\.co\.jp$/;

  acceptsTargetUrl(url: URL): boolean {
    return this.hostPattern.test(url.hostname);
  }

  constructor(private readonly config: ConfigService) {}

  async generateAffiliateLink({ productUrl }: AffiliateLinkInput): Promise<AffiliateLinkResult> {
    this.parseUrl(productUrl);

    const affiliateId = this.config.get<string>('RAKUTEN_AFFILIATE_ID');
    if (!affiliateId) {
      throw new InternalServerErrorException(
        'RAKUTEN_AFFILIATE_ID não configurado — necessário para integrar com a Rakuten',
      );
    }

    const generatedUrl = `${HYBRID_GATEWAY_URL}/${affiliateId}/?pc=${encodeURIComponent(productUrl)}`;
    return { generatedUrl };
  }

  async validateProductUrl(productUrl: string): Promise<ProductData> {
    const { shopCode, itemCode } = this.extractItemCodes(this.parseUrl(productUrl));
    if (!shopCode || !itemCode) {
      throw new BadRequestException('Não foi possível identificar o item na URL da Rakuten');
    }

    const applicationId = this.config.get<string>('RAKUTEN_APPLICATION_ID');
    if (!applicationId) {
      throw new InternalServerErrorException(
        'RAKUTEN_APPLICATION_ID não configurado — necessário para consultar a Rakuten Ichiba Item Search API',
      );
    }

    const query = new URLSearchParams({
      applicationId,
      shopCode,
      itemCode: `${shopCode}:${itemCode}`,
      formatVersion: '2',
    });

    const response = await fetchWithTimeout(`${ITEM_SEARCH_URL}?${query.toString()}`);
    if (!response.ok) {
      throw new InternalServerErrorException('Falha ao chamar a Rakuten Ichiba Item Search API');
    }

    const data = (await response.json()) as RakutenItemSearchResponse;
    if (data.error) {
      throw new BadRequestException(data.error_description ?? data.error);
    }

    const item = data.Items?.[0]?.Item;
    if (!item) {
      throw new BadRequestException('Produto não encontrado na Rakuten Ichiba Item Search API');
    }

    return {
      title: item.itemName,
      price: item.itemPrice,
      currency: 'JPY',
      imageUrl: item.mediumImageUrls?.[0]?.imageUrl,
    };
  }

  // Rakuten Affiliate (Japão) não exige assinatura de requisição para gerar
  // o link: publicadores recebem um affiliateId no cadastro do programa
  // (affiliate.rakuten.co.jp) e o link rastreável é o próprio redirect
  // oficial via o gateway "hgc" (hb.afl.rakuten.co.jp), que encaminha para a
  // URL de destino informada em "pc". A consulta de dados do produto usa a
  // Ichiba Item Search API pública (webservice.rakuten.co.jp), filtrando
  // por shopCode/itemCode extraídos da URL — validar o parâmetro exato de
  // "itemCode" combinado (shopCode:itemCode) contra o Rakuten Web Service
  // antes de produção.
  private parseUrl(rawUrl: string): URL {
    let url: URL;
    try {
      url = new URL(rawUrl);
    } catch {
      throw new BadRequestException('URL de produto inválida');
    }
    if (!this.hostPattern.test(url.hostname)) {
      throw new BadRequestException('A URL informada não é da Rakuten');
    }
    return url;
  }

  private extractItemCodes(url: URL): { shopCode: string | null; itemCode: string | null } {
    const match = url.pathname.match(/^\/([^/]+)\/([^/]+)\/?$/);
    return { shopCode: match?.[1] ?? null, itemCode: match?.[2] ?? null };
  }
}
