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

const GATEWAY_URL = 'https://api.jd.com/routerjson';

interface JdPromotionLinkResponse {
  jd_union_open_promotion_byunionid_get_responce?: {
    getResult?: string;
  };
  error_response?: { zh_desc?: string; en_desc?: string };
}

interface JdPromotionCodeResult {
  code: number;
  message?: string;
  data?: { shortURL?: string; clickURL?: string };
}

interface JdGoodsQueryResponse {
  jd_union_open_goods_promotiongoodsinfo_query_responce?: {
    queryResult?: string;
  };
  error_response?: { zh_desc?: string; en_desc?: string };
}

interface JdGoodsQueryResult {
  code: number;
  message?: string;
  data?: {
    skuName?: string;
    price?: number;
    imageUrl?: string;
  }[];
}

@Injectable()
export class JdUnionProvider implements MarketplaceProvider {
  static readonly marketplace: Marketplace = 'JD_COM';

  private readonly hostPattern = /(^|\.)jd\.com$/;

  acceptsTargetUrl(url: URL): boolean {
    return this.hostPattern.test(url.hostname);
  }

  constructor(private readonly config: ConfigService) {}

  async generateAffiliateLink({
    productUrl,
    affiliateTag,
  }: AffiliateLinkInput): Promise<AffiliateLinkResult> {
    const skuId = this.extractSkuId(this.parseUrl(productUrl));
    if (!skuId) {
      throw new BadRequestException('Não foi possível identificar o SKU na URL da JD.com');
    }

    const data = await this.call<JdPromotionLinkResponse>('jd.union.open.promotion.byunionid.get', {
      promotionCodeReq: JSON.stringify({
        materialId: productUrl,
        unionId: affiliateTag,
      }),
    });

    const raw = data.jd_union_open_promotion_byunionid_get_responce?.getResult;
    const result = raw ? (JSON.parse(raw) as JdPromotionCodeResult) : undefined;
    const link = result?.data?.shortURL ?? result?.data?.clickURL;

    if (!link) {
      throw new InternalServerErrorException(
        this.errorMessage(data) ??
          result?.message ??
          'A API da JD Union não retornou um link de afiliado',
      );
    }

    return { generatedUrl: link };
  }

  async validateProductUrl(productUrl: string): Promise<ProductData> {
    const skuId = this.extractSkuId(this.parseUrl(productUrl));
    if (!skuId) {
      throw new BadRequestException('Não foi possível identificar o SKU na URL da JD.com');
    }

    const data = await this.call<JdGoodsQueryResponse>(
      'jd.union.open.goods.promotiongoodsinfo.query',
      { skuIds: skuId },
    );

    const raw = data.jd_union_open_goods_promotiongoodsinfo_query_responce?.queryResult;
    const result = raw ? (JSON.parse(raw) as JdGoodsQueryResult) : undefined;
    const product = result?.data?.[0];

    if (!product) {
      throw new BadRequestException(
        this.errorMessage(data) ?? result?.message ?? 'Produto não encontrado na API da JD Union',
      );
    }

    return {
      title: product.skuName ?? '',
      price: product.price,
      currency: 'CNY',
      imageUrl: product.imageUrl,
    };
  }

  // JD Union (京东联盟) Open API: gateway "TOP-like" da JD (antigo nome em
  // inglês "360buy"), autenticado com app_key + access_token OAuth2 obtido
  // no console de desenvolvedor (union.jd.com), assinatura MD5 do secret +
  // parâmetros ordenados + secret, em maiúsculas, e os parâmetros de negócio
  // embrulhados em JSON dentro do campo "360buy_param_json". O nome exato do
  // método e o formato de retorno (string JSON aninhada em getResult/
  // queryResult) seguem a documentação pública da JD Union — validar contra
  // o console de desenvolvedor da conta antes de produção.
  private async call<T>(method: string, businessParams: Record<string, string>): Promise<T> {
    const appKey = this.config.get<string>('JD_UNION_APP_KEY');
    const appSecret = this.config.get<string>('JD_UNION_APP_SECRET');
    const accessToken = this.config.get<string>('JD_UNION_ACCESS_TOKEN');
    if (!appKey || !appSecret || !accessToken) {
      throw new InternalServerErrorException(
        'JD_UNION_APP_KEY/JD_UNION_APP_SECRET/JD_UNION_ACCESS_TOKEN não configuradas — necessárias para integrar com a JD Union',
      );
    }

    const params: Record<string, string> = {
      method,
      app_key: appKey,
      access_token: accessToken,
      timestamp: new Date().toISOString().replace('T', ' ').slice(0, 19),
      format: 'json',
      v: '1.0',
      sign_method: 'md5',
      '360buy_param_json': JSON.stringify(businessParams),
    };

    const baseString = Object.keys(params)
      .sort()
      .map((key) => `${key}${params[key]}`)
      .join('');
    params.sign = createHash('md5')
      .update(`${appSecret}${baseString}${appSecret}`)
      .digest('hex')
      .toUpperCase();

    const response = await fetchWithTimeout(
      `${GATEWAY_URL}?${new URLSearchParams(params).toString()}`,
      {
        method: 'GET',
      },
    );

    if (!response.ok) {
      throw new InternalServerErrorException('Falha ao chamar a API da JD Union');
    }

    return response.json() as Promise<T>;
  }

  private errorMessage(data: {
    error_response?: { zh_desc?: string; en_desc?: string };
  }): string | null {
    return data.error_response?.en_desc ?? data.error_response?.zh_desc ?? null;
  }

  private parseUrl(rawUrl: string): URL {
    let url: URL;
    try {
      url = new URL(rawUrl);
    } catch {
      throw new BadRequestException('URL de produto inválida');
    }
    if (!this.hostPattern.test(url.hostname)) {
      throw new BadRequestException('A URL informada não é da JD.com');
    }
    return url;
  }

  private extractSkuId(url: URL): string | null {
    const match = url.pathname.match(/\/(\d+)\.html$/);
    return match ? match[1] : null;
  }
}
