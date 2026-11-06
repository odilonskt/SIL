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

interface EbayTokenResponse {
  access_token: string;
  expires_in: number;
}

interface EbayItem {
  title: string;
  price?: { value: string; currency: string };
  marketingPrice?: {
    originalPrice?: { value: string; currency: string };
  };
  image?: { imageUrl: string };
  shortDescription?: string;
  estimatedAvailabilities?: { estimatedAvailabilityStatus?: string }[];
}

@Injectable()
export class EbayProvider implements MarketplaceProvider {
  static readonly marketplace: Marketplace = 'EBAY';

  private readonly hostPattern = /(^|\.)ebay\.(com|com\.br|co\.uk|de)$/;

  acceptsTargetUrl(url: URL): boolean {
    return this.hostPattern.test(url.hostname);
  }

  // Cache simples em memória do token de app (client_credentials) — evita
  // pedir um token novo a cada chamada; um novo é buscado só quando o
  // anterior expira. Suficiente pra uma instância só; num deploy com
  // múltiplas instâncias cada uma teria seu próprio cache, o que é só uma
  // pequena ineficiência, não um problema de corretude.
  private cachedToken: { value: string; expiresAt: number } | null = null;

  constructor(private readonly config: ConfigService) {}

  async generateAffiliateLink({ productUrl }: AffiliateLinkInput): Promise<AffiliateLinkResult> {
    // O Programa de Parceiros da eBay (EPN) gera links via a Partner
    // Network API ou uma ferramenta própria, não um parâmetro simples na
    // URL — sem essa integração configurada, não fabricamos um link.
    this.parseUrl(productUrl);
    throw new BadRequestException(
      'Geração de link de afiliado da eBay ainda não está disponível (depende do eBay Partner Network)',
    );
  }

  async validateProductUrl(productUrl: string): Promise<ProductData> {
    const legacyItemId = this.extractLegacyItemId(this.parseUrl(productUrl));
    if (!legacyItemId) {
      throw new BadRequestException('Não foi possível identificar o ID do produto na URL da eBay');
    }

    const token = await this.getAccessToken();
    const response = await fetchWithTimeout(
      `https://api.ebay.com/buy/browse/v1/item/get_item_by_legacy_id?legacy_item_id=${legacyItemId}`,
      {
        headers: {
          Authorization: `Bearer ${token}`,
          'X-EBAY-C-MARKETPLACE-ID': 'EBAY_US',
        },
      },
    );
    if (!response.ok) {
      throw new BadRequestException('Produto não encontrado na API da eBay');
    }

    const item = (await response.json()) as EbayItem;
    return {
      title: item.title,
      price: item.price ? Number(item.price.value) : undefined,
      originalPrice: item.marketingPrice?.originalPrice
        ? Number(item.marketingPrice.originalPrice.value)
        : undefined,
      currency: item.price?.currency,
      imageUrl: item.image?.imageUrl,
      availability: item.estimatedAvailabilities?.[0]?.estimatedAvailabilityStatus,
      description: item.shortDescription,
    };
  }

  private async getAccessToken(): Promise<string> {
    if (this.cachedToken && this.cachedToken.expiresAt > Date.now()) {
      return this.cachedToken.value;
    }

    const clientId = this.config.get<string>('EBAY_CLIENT_ID');
    const clientSecret = this.config.get<string>('EBAY_CLIENT_SECRET');
    if (!clientId || !clientSecret) {
      throw new InternalServerErrorException(
        'EBAY_CLIENT_ID/EBAY_CLIENT_SECRET não configuradas — necessárias para buscar dados de produtos da eBay',
      );
    }

    const credentials = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
    const response = await fetchWithTimeout('https://api.ebay.com/identity/v1/oauth2/token', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${credentials}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        grant_type: 'client_credentials',
        scope: 'https://api.ebay.com/oauth/api_scope',
      }),
    });
    if (!response.ok) {
      throw new InternalServerErrorException('Falha ao autenticar com a API da eBay');
    }

    const data = (await response.json()) as EbayTokenResponse;
    // Renova 60s antes de expirar de verdade, pra não correr risco de usar
    // um token que expirou entre a leitura do cache e a chamada real.
    this.cachedToken = {
      value: data.access_token,
      expiresAt: Date.now() + (data.expires_in - 60) * 1000,
    };
    return this.cachedToken.value;
  }

  private parseUrl(rawUrl: string): URL {
    let url: URL;
    try {
      url = new URL(rawUrl);
    } catch {
      throw new BadRequestException('URL de produto inválida');
    }
    if (!this.hostPattern.test(url.hostname)) {
      throw new BadRequestException('A URL informada não é da eBay');
    }
    return url;
  }

  private extractLegacyItemId(url: URL): string | null {
    const match = url.pathname.match(/\/itm\/(?:[^/]+\/)?(\d+)/);
    return match ? match[1] : null;
  }
}
