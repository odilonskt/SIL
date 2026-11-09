import { BadRequestException, Injectable, InternalServerErrorException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash } from 'crypto';
import { Marketplace } from '../../../../generated/prisma/client';
import { fetchWithTimeout } from '../../shared/http/fetch-with-timeout';
import {
  AffiliateLinkInput,
  AffiliateLinkResult,
  MarketplaceProvider,
  ProductData,
} from '../interfaces/marketplace-provider.interface';

const GRAPHQL_URL = 'https://open-api.affiliate.shopee.com.br/graphql';

interface ShopeeGraphQLResponse<T> {
  data?: T;
  errors?: { message: string }[];
}

interface GenerateShortLinkData {
  generateShortLink: { shortLink: string };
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
export class ShopeeProvider implements MarketplaceProvider {
  static readonly marketplace: Marketplace = 'SHOPEE';

  private readonly hostPattern = /(^|\.)shopee\.com\.br$/;

  acceptsTargetUrl(url: URL): boolean {
    return this.hostPattern.test(url.hostname);
  }

  constructor(private readonly config: ConfigService) {}

  async generateAffiliateLink({ productUrl }: AffiliateLinkInput): Promise<AffiliateLinkResult> {
    this.parseUrl(productUrl);

    const data = await this.call<GenerateShortLinkData>(
      `mutation{ generateShortLink(input:{originUrl:"${this.escape(productUrl)}"}){ shortLink } }`,
    );

    const shortLink = data.generateShortLink?.shortLink;
    if (!shortLink) {
      throw new InternalServerErrorException('A API de afiliados da Shopee não retornou um link');
    }

    return { generatedUrl: shortLink };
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
  private async call<T>(query: string): Promise<T> {
    const appId = this.config.get<string>('SHOPEE_AFFILIATE_APP_ID');
    const secret = this.config.get<string>('SHOPEE_AFFILIATE_SECRET');
    if (!appId || !secret) {
      throw new InternalServerErrorException(
        'SHOPEE_AFFILIATE_APP_ID/SHOPEE_AFFILIATE_SECRET não configuradas — necessárias para integrar com a Shopee',
      );
    }

    const payload = JSON.stringify({ query });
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

  private escape(value: string): string {
    return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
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
