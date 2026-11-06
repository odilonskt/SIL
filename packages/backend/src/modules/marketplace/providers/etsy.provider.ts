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

interface EtsyImage {
  url_570xN?: string;
  url_fullxfull?: string;
}

interface EtsyListing {
  title: string;
  description?: string;
  price?: { amount: number; divisor: number; currency_code: string };
  state?: string;
  images?: EtsyImage[];
}

@Injectable()
export class EtsyProvider implements MarketplaceProvider {
  static readonly marketplace: Marketplace = 'ETSY';

  private readonly hostPattern = /(^|\.)etsy\.com$/;

  acceptsTargetUrl(url: URL): boolean {
    return this.hostPattern.test(url.hostname);
  }

  constructor(private readonly config: ConfigService) {}

  async generateAffiliateLink({ productUrl }: AffiliateLinkInput): Promise<AffiliateLinkResult> {
    // O programa de afiliados da Etsy (via Awin/CJ) usa um link de rede de
    // afiliados gerado fora da Etsy, não um parâmetro simples na própria
    // URL — sem essa integração de rede configurada, não fabricamos um
    // parâmetro que não existiria de verdade.
    this.parseUrl(productUrl);
    throw new BadRequestException(
      'Geração de link de afiliado da Etsy ainda não está disponível (depende de uma rede de afiliados externa)',
    );
  }

  async validateProductUrl(productUrl: string): Promise<ProductData> {
    const apiKey = this.config.get<string>('ETSY_API_KEY');
    if (!apiKey) {
      throw new InternalServerErrorException(
        'ETSY_API_KEY não configurada — necessária para buscar dados de produtos da Etsy',
      );
    }

    const listingId = this.extractListingId(this.parseUrl(productUrl));
    if (!listingId) {
      throw new BadRequestException('Não foi possível identificar o ID do produto na URL da Etsy');
    }

    const response = await fetchWithTimeout(
      `https://openapi.etsy.com/v3/application/listings/${listingId}?includes=Images`,
      { headers: { 'x-api-key': apiKey } },
    );
    if (!response.ok) {
      throw new BadRequestException('Produto não encontrado na API da Etsy');
    }

    const listing = (await response.json()) as EtsyListing;
    const price = listing.price ? listing.price.amount / listing.price.divisor : undefined;

    return {
      title: listing.title,
      price,
      currency: listing.price?.currency_code,
      imageUrl: listing.images?.[0]?.url_570xN ?? listing.images?.[0]?.url_fullxfull,
      availability: listing.state,
      description: listing.description,
    };
  }

  private parseUrl(rawUrl: string): URL {
    let url: URL;
    try {
      url = new URL(rawUrl);
    } catch {
      throw new BadRequestException('URL de produto inválida');
    }
    if (!this.hostPattern.test(url.hostname)) {
      throw new BadRequestException('A URL informada não é da Etsy');
    }
    return url;
  }

  private extractListingId(url: URL): string | null {
    const match = url.pathname.match(/\/listing\/(\d+)/);
    return match ? match[1] : null;
  }
}
