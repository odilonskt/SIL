import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Injectable,
  InternalServerErrorException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash } from 'crypto';
import { Marketplace } from '../../../../generated/prisma/client';
import { fetchWithTimeout } from '../../shared/http/fetch-with-timeout';
import {
  AffiliateLinkInput,
  AffiliateLinkResult,
  MarketplaceProvider,
  OfferSearchFilter,
  OfferSearchPage,
  OfferSearchProvider,
  ProductData,
} from '../interfaces/marketplace-provider.interface';

const GRAPHQL_URL = 'https://open-api.affiliate.shopee.com.br/graphql';

// Teto de itens por página da API e de sub-IDs por link (documentação pública; validar no Explorer).
const MAX_PAGE_SIZE = 50;
const MAX_SUB_IDS = 5;
const SUB_ID = /^[A-Za-z0-9_-]{1,64}$/;

interface ShopeeGraphQLResponse<T> {
  data?: T;
  errors?: { message: string }[];
}

interface GenerateShortLinkData {
  generateShortLink: { shortLink: string };
}

interface OfferSearchData {
  productOfferV2: {
    nodes: {
      itemId: string | number;
      productName: string;
      price?: string;
      priceMin?: string;
      priceDiscountRate?: number;
      imageUrl?: string;
      offerLink: string;
    }[];
    pageInfo?: { page?: number; hasNextPage?: boolean };
  };
}

interface ProductOfferData {
  productOfferV2: {
    nodes: {
      productName: string;
      price: string;
      priceMin?: string;
      priceMax?: string;
      imageUrl?: string;
      offerLink: string;
    }[];
  };
}

@Injectable()
export class ShopeeProvider implements MarketplaceProvider, OfferSearchProvider {
  static readonly marketplace: Marketplace = 'SHOPEE';

  private readonly hostPattern = /(^|\.)shopee\.com\.br$/;

  acceptsTargetUrl(url: URL): boolean {
    return this.hostPattern.test(url.hostname);
  }

  constructor(private readonly config: ConfigService) {}

  async generateAffiliateLink({
    productUrl,
    subIds,
  }: AffiliateLinkInput): Promise<AffiliateLinkResult> {
    this.parseUrl(productUrl);
    const cleanSubIds = this.validateSubIds(subIds);

    // Valores por variáveis GraphQL (nunca interpolados na query): a URL vem do usuário.
    const data = await this.call<GenerateShortLinkData>(
      'mutation($originUrl:String!,$subIds:[String]){ generateShortLink(input:{originUrl:$originUrl,subIds:$subIds}){ shortLink } }',
      { originUrl: productUrl, subIds: cleanSubIds },
    );

    const shortLink = data.generateShortLink?.shortLink;
    if (!shortLink) {
      throw new InternalServerErrorException('A API de afiliados da Shopee não retornou um link');
    }

    return { generatedUrl: shortLink };
  }

  /**
   * Descobre ofertas pela API oficial (#479): palavra-chave e paginação vão para a API; faixa de preço e desconto
   * mínimo são filtrados aqui, porque a API não os aceita como argumento. A página devolve só o que passou nos
   * filtros, mas `hasNextPage` vem da API: o chamador decide se pede a próxima.
   */
  async searchOffers(filter: OfferSearchFilter): Promise<OfferSearchPage> {
    const keyword = filter.keyword.trim();
    if (!keyword) {
      throw new BadRequestException('Informe uma palavra-chave para buscar ofertas');
    }
    const page = Math.max(1, Math.floor(filter.page ?? 1));
    const limit = Math.min(MAX_PAGE_SIZE, Math.max(1, Math.floor(filter.limit ?? 20)));

    const data = await this.call<OfferSearchData>(
      'query($keyword:String,$page:Int,$limit:Int){ productOfferV2(keyword:$keyword,page:$page,limit:$limit,sortType:2){ nodes{ itemId productName price priceMin priceDiscountRate imageUrl offerLink } pageInfo{ page hasNextPage } } }',
      { keyword, page, limit },
    );
    const result = data.productOfferV2;
    const priceCheckedAt = new Date();

    const offers = (result?.nodes ?? []).flatMap((node) => {
      const price = Number(node.price ?? node.priceMin);
      if (!Number.isFinite(price) || price <= 0 || !node.offerLink) return [];
      const discountPercent =
        node.priceDiscountRate != null && node.priceDiscountRate > 0
          ? node.priceDiscountRate
          : undefined;
      // Preço anterior derivado do desconto informado pela API; sem desconto, não há "de/por" (BR-CONT-001).
      const originalPrice =
        discountPercent !== undefined && discountPercent < 100
          ? Math.round((price / (1 - discountPercent / 100)) * 100) / 100
          : undefined;
      if (filter.minPrice !== undefined && price < filter.minPrice) return [];
      if (filter.maxPrice !== undefined && price > filter.maxPrice) return [];
      if (
        filter.minDiscountPercent !== undefined &&
        (discountPercent ?? 0) < filter.minDiscountPercent
      ) {
        return [];
      }
      return [
        {
          externalId: String(node.itemId),
          title: node.productName,
          price,
          originalPrice,
          discountPercent,
          imageUrl: node.imageUrl,
          offerLink: node.offerLink,
          priceCheckedAt,
        },
      ];
    });

    return {
      offers,
      page: result?.pageInfo?.page ?? page,
      hasNextPage: Boolean(result?.pageInfo?.hasNextPage),
    };
  }

  async validateProductUrl(productUrl: string): Promise<ProductData> {
    const itemId = this.extractItemId(this.parseUrl(productUrl));
    if (!itemId) {
      throw new BadRequestException(
        'Não foi possível identificar o ID do produto na URL da Shopee',
      );
    }

    const data = await this.call<ProductOfferData>(
      `query{ productOfferV2(itemId:${itemId}){ nodes{ productName price priceMin priceMax imageUrl offerLink } } }`,
    );

    const product = data.productOfferV2?.nodes?.[0];
    if (!product) {
      throw new BadRequestException('Produto não encontrado na API de afiliados da Shopee');
    }

    return {
      title: product.productName,
      price: product.price ? Number(product.price) : undefined,
      currency: 'BRL',
      imageUrl: product.imageUrl,
    };
  }

  // Esquema de assinatura do Shopee Affiliate Open API (Brasil):
  // Authorization: "SHA256 Credential=<appId>, Signature=<sig>, Timestamp=<ts>"
  // sig = SHA256(appId + timestamp + payload + secret) em hex. O schema
  // GraphQL exato (nomes de campo) foi inferido da documentação/SDKs
  // públicos, já que o explorer oficial é uma SPA que não pôde ser
  // renderizada por aqui — validar contra o Explorer antes de produção.
  private async call<T>(query: string, variables?: Record<string, unknown>): Promise<T> {
    const appId = this.config.get<string>('SHOPEE_AFFILIATE_APP_ID');
    const secret = this.config.get<string>('SHOPEE_AFFILIATE_SECRET');
    if (!appId || !secret) {
      throw new InternalServerErrorException(
        'SHOPEE_AFFILIATE_APP_ID/SHOPEE_AFFILIATE_SECRET não configuradas — necessárias para integrar com a Shopee',
      );
    }

    const payload = JSON.stringify(variables ? { query, variables } : { query });
    const timestamp = Math.floor(Date.now() / 1000).toString();
    const signature = createHash('sha256')
      .update(`${appId}${timestamp}${payload}${secret}`)
      .digest('hex');

    const response = await fetchWithTimeout(GRAPHQL_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `SHA256 Credential=${appId}, Signature=${signature}, Timestamp=${timestamp}`,
      },
      body: payload,
    });

    if (response.status === HttpStatus.TOO_MANY_REQUESTS) {
      // Limite da API: quem chama registra o motivo e tenta no próximo ciclo (#479).
      throw new HttpException(
        'Limite de chamadas da API de afiliados da Shopee atingido',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    if (response.status === HttpStatus.UNAUTHORIZED || response.status === HttpStatus.FORBIDDEN) {
      throw new InternalServerErrorException('Credenciais da API de afiliados da Shopee inválidas');
    }
    if (!response.ok) {
      throw new InternalServerErrorException('Falha ao chamar a API de afiliados da Shopee');
    }

    const body = (await response.json()) as ShopeeGraphQLResponse<T>;
    if (body.errors?.length) {
      throw new BadRequestException(body.errors[0].message);
    }
    if (!body.data) {
      throw new InternalServerErrorException('Resposta inesperada da API de afiliados da Shopee');
    }
    return body.data;
  }

  private validateSubIds(subIds?: string[]): string[] | undefined {
    if (!subIds?.length) return undefined;
    if (subIds.length > MAX_SUB_IDS || !subIds.every((id) => SUB_ID.test(id))) {
      throw new BadRequestException('Sub-ID inválido para o link da Shopee');
    }
    return subIds;
  }

  private parseUrl(rawUrl: string): URL {
    let url: URL;
    try {
      url = new URL(rawUrl);
    } catch {
      throw new BadRequestException('URL de produto inválida');
    }
    if (!this.hostPattern.test(url.hostname)) {
      throw new BadRequestException('A URL informada não é da Shopee');
    }
    return url;
  }

  private extractItemId(url: URL): string | null {
    const match =
      url.pathname.match(/-i\.\d+\.(\d+)$/) ?? url.pathname.match(/\/product\/\d+\/(\d+)/);
    return match ? match[1] : null;
  }
}
