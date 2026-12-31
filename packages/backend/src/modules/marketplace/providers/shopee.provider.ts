import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Injectable,
  InternalServerErrorException,
} from '@nestjs/common';
import { parseStoreCredential } from './store-credential';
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

// Códigos de erro da Open API (Shopee Affiliate Open API, "Error Codes", lido em 2026-12-09). Os erros
// chegam com HTTP 200 e o código em `errors[].extensions.code`.
const SHOPEE_SIGNATURE_INVALID = 10020; // assinatura incorreta ou expirada (relógio a mais de 10 min do servidor)
const SHOPEE_RATE_LIMITED = 10030; // acima de 2000 chamadas/hora
const SHOPEE_NO_API_ACCESS = 10035; // não está na tabela pública: visto na resposta real da Shopee
const GRAPHQL_URL = 'https://open-api.affiliate.shopee.com.br/graphql';

// Teto de itens por página da API e de sub-IDs por link (documentação pública; validar no Explorer).
const MAX_PAGE_SIZE = 50;
const MAX_SUB_IDS = 5;
const SUB_ID = /^[A-Za-z0-9_-]{1,64}$/;

interface ShopeeGraphQLResponse<T> {
  data?: T;
  errors?: { message: string; extensions?: { code?: number } }[];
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

  async generateAffiliateLink({
    productUrl,
    subIds,
    affiliateTag,
  }: AffiliateLinkInput): Promise<AffiliateLinkResult> {
    this.parseUrl(productUrl);
    const cleanSubIds = this.validateSubIds(subIds);

    // Valores por variáveis GraphQL (nunca interpolados na query): a URL vem do usuário.
    const data = await this.call<GenerateShortLinkData>(
      'mutation($originUrl:String!,$subIds:[String!]){ generateShortLink(input:{originUrl:$originUrl,subIds:$subIds}){ shortLink } }',
      { originUrl: productUrl, subIds: cleanSubIds },
      affiliateTag,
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
  async searchOffers(filter: OfferSearchFilter, credential?: string): Promise<OfferSearchPage> {
    const keyword = filter.keyword.trim();
    if (!keyword) {
      throw new BadRequestException('Informe uma palavra-chave para buscar ofertas');
    }
    const page = Math.max(1, Math.floor(filter.page ?? 1));
    const limit = Math.min(MAX_PAGE_SIZE, Math.max(1, Math.floor(filter.limit ?? 20)));

    const data = await this.call<OfferSearchData>(
      'query($keyword:String,$page:Int,$limit:Int){ productOfferV2(keyword:$keyword,page:$page,limit:$limit,sortType:2){ nodes{ itemId productName price priceMin priceDiscountRate imageUrl offerLink } pageInfo{ page hasNextPage } } }',
      { keyword, page, limit },
      credential,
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

  async validateProductUrl(productUrl: string, credential?: string): Promise<ProductData> {
    const itemId = this.extractItemId(this.parseUrl(productUrl));
    if (!itemId) {
      throw new BadRequestException(
        'Não foi possível identificar o ID do produto na URL da Shopee',
      );
    }

    const data = await this.call<ProductOfferData>(
      `query{ productOfferV2(itemId:${itemId}){ nodes{ productName price priceMin priceMax imageUrl offerLink } } }`,
      undefined,
      credential,
    );

    const product = data.productOfferV2?.nodes?.[0];
    if (!product) {
      throw new BadRequestException('Produto não encontrado na API de afiliados da Shopee');
    }

    return {
      title: product.productName,
      externalId: itemId,
      price: product.price ? Number(product.price) : undefined,
      currency: 'BRL',
      imageUrl: product.imageUrl,
    };
  }

  // Esquema de assinatura do Shopee Affiliate Open API (Brasil):
  // Authorization: "SHA256 Credential=<appId>, Signature=<sig>, Timestamp=<ts>"
  // sig = SHA256(appId + timestamp + payload + secret) em hex minúsculo. Conferido em 2026-12-09 no
  // código do Explorer oficial (open-api.affiliate.shopee.com.br/explorer) e no texto "Signature
  // Calculation" da doc: é SHA256 simples, não HMAC; o timestamp (segundos) pode diferir até 10 min do
  // servidor. `generateShortLink(input:{originUrl, subIds:[String]})` (até 5 sub-IDs) e `itemId: Int64`
  // vêm do schema embutido no Explorer V2.
  private async call<T>(
    query: string,
    variables: Record<string, unknown> | undefined,
    credential: string | undefined,
  ): Promise<T> {
    // Chaves do próprio usuário (Credenciais): a comissão vai para quem gerou o link (BR-MKT-002).
    const { appId, secret } = parseStoreCredential('Shopee', credential, ['appId', 'secret']);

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
      const [first] = body.errors;
      if (first.extensions?.code === SHOPEE_RATE_LIMITED) {
        throw new HttpException(
          'Limite de chamadas da API de afiliados da Shopee atingido (2000 por hora). Tente novamente mais tarde',
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
      if (first.extensions?.code === SHOPEE_SIGNATURE_INVALID) {
        throw new BadRequestException(
          'A Shopee recusou a assinatura. Confira o AppID e a chave em Credenciais e se o relógio do servidor está certo',
        );
      }
      // 10035: o AppID existe mas a conta não tem a API liberada (visto na resposta real da Shopee).
      if (first.extensions?.code === SHOPEE_NO_API_ACCESS) {
        throw new BadRequestException(
          'Sua conta de afiliado da Shopee ainda não tem acesso à API. Confira o AppID e a chave em Credenciais e peça a liberação no painel de afiliados da Shopee',
        );
      }
      throw new BadRequestException(first.message);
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
