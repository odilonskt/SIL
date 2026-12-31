import { BadRequestException, Injectable, InternalServerErrorException } from '@nestjs/common';
import { createHmac } from 'crypto';
import { Marketplace } from '../../../../generated/prisma/client';
import { fetchWithTimeout } from '../../shared/http/fetch-with-timeout';
import {
  AffiliateLinkInput,
  AffiliateLinkResult,
  MarketplaceProvider,
  ProductData,
} from '../interfaces/marketplace-provider.interface';
import { parseStoreCredential } from './store-credential';

const SYNC_URL = 'https://api-sg.aliexpress.com/sync';

interface AliExpressLinkGenerateResponse {
  aliexpress_affiliate_link_generate_response?: {
    resp_result?: {
      resp_code?: number;
      resp_msg?: string;
      result?: {
        promotion_links?: { promotion_link?: { promotion_link: string }[] };
      };
    };
  };
  error_response?: { msg?: string };
}

interface AliExpressProductDetailResponse {
  aliexpress_affiliate_productdetail_get_response?: {
    resp_result?: {
      resp_code?: number;
      resp_msg?: string;
      result?: {
        products?: {
          product?: {
            product_title: string;
            target_sale_price?: string;
            target_sale_price_currency?: string;
            target_original_price?: string;
            product_main_image_url?: string;
          }[];
        };
      };
    };
  };
  error_response?: { msg?: string };
}

@Injectable()
export class AliExpressProvider implements MarketplaceProvider {
  static readonly marketplace: Marketplace = 'ALIEXPRESS';

  private readonly hostPattern = /(^|\.)aliexpress\.(com|us|com\.br)$/;

  acceptsTargetUrl(url: URL): boolean {
    return this.hostPattern.test(url.hostname);
  }

  async generateAffiliateLink({
    productUrl,
    affiliateTag,
  }: AffiliateLinkInput): Promise<AffiliateLinkResult> {
    this.parseUrl(productUrl);

    const data = await this.call<AliExpressLinkGenerateResponse>(
      'aliexpress.affiliate.link.generate',
      {
        promotion_link_type: '0',
        source_values: productUrl,
        // tracking_id é o ID de rastreio do portal; o par appKey/appSecret só assina a chamada.
        tracking_id: this.trackingId(affiliateTag),
      },
      affiliateTag,
    );

    const link =
      data.aliexpress_affiliate_link_generate_response?.resp_result?.result?.promotion_links
        ?.promotion_link?.[0]?.promotion_link;

    if (!link) {
      throw new InternalServerErrorException(
        this.errorMessage(data) ?? 'A API da AliExpress não retornou um link de afiliado',
      );
    }

    return { generatedUrl: link };
  }

  async validateProductUrl(productUrl: string, credential?: string): Promise<ProductData> {
    const productId = this.extractProductId(this.parseUrl(productUrl));
    if (!productId) {
      throw new BadRequestException(
        'Não foi possível identificar o ID do produto na URL da AliExpress',
      );
    }

    const data = await this.call<AliExpressProductDetailResponse>(
      'aliexpress.affiliate.productdetail.get',
      { product_ids: productId },
      credential,
    );

    const product =
      data.aliexpress_affiliate_productdetail_get_response?.resp_result?.result?.products
        ?.product?.[0];

    if (!product) {
      throw new BadRequestException(
        this.errorMessage(data) ?? 'Produto não encontrado na API da AliExpress',
      );
    }

    return {
      title: product.product_title,
      externalId: productId,
      price: product.target_sale_price ? Number(product.target_sale_price) : undefined,
      originalPrice: product.target_original_price
        ? Number(product.target_original_price)
        : undefined,
      currency: product.target_sale_price_currency,
      imageUrl: product.product_main_image_url,
    };
  }

  // Assinatura HMAC-SHA256 do gateway "sync" (api-sg.aliexpress.com) do
  // AliExpress Open Platform: concatena chave+valor de todos os parâmetros
  // ordenados alfabeticamente (sem separador) e assina com o app secret,
  // igual ao esquema documentado em openservice.aliexpress.com/doc/api.htm.
  private async call<T>(
    method: string,
    businessParams: Record<string, string>,
    credential: string | undefined,
  ): Promise<T> {
    const { appKey, appSecret } = parseStoreCredential('AliExpress', credential, [
      'appKey',
      'appSecret',
    ]);

    const params: Record<string, string> = {
      ...businessParams,
      app_key: appKey,
      method,
      timestamp: Date.now().toString(),
      sign_method: 'sha256',
      v: '2.0',
      format: 'json',
    };

    const baseString = Object.keys(params)
      .sort()
      .map((key) => `${key}${params[key]}`)
      .join('');
    params.sign = createHmac('sha256', appSecret).update(baseString).digest('hex').toUpperCase();

    const response = await fetchWithTimeout(SYNC_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(params),
    });

    if (!response.ok) {
      throw new InternalServerErrorException('Falha ao chamar a API da AliExpress');
    }

    return response.json() as Promise<T>;
  }

  private trackingId(credential: string): string {
    parseStoreCredential('AliExpress', credential, ['appKey', 'appSecret']); // valida antes de ler o resto
    const raw = (JSON.parse(credential) as { trackingId?: unknown }).trackingId;
    return typeof raw === 'string' && raw ? raw : 'default';
  }

  private errorMessage(data: { error_response?: { msg?: string } }): string | null {
    return data.error_response?.msg ?? null;
  }

  private parseUrl(rawUrl: string): URL {
    let url: URL;
    try {
      url = new URL(rawUrl);
    } catch {
      throw new BadRequestException('URL de produto inválida');
    }
    if (!this.hostPattern.test(url.hostname)) {
      throw new BadRequestException('A URL informada não é da AliExpress');
    }
    return url;
  }

  private extractProductId(url: URL): string | null {
    const match = url.pathname.match(/\/item\/(\d+)\.html/);
    return match ? match[1] : null;
  }
}
