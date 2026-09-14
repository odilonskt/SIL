import { BadRequestException, Injectable } from '@nestjs/common';
import {
  AffiliateLinkInput,
  AffiliateLinkResult,
  MarketplaceProvider,
  ProductData,
} from '../interfaces/marketplace-provider.interface';

interface MercadoLivreItem {
  title: string;
  price: number;
  currency_id: string;
  thumbnail: string;
  status: string;
}

@Injectable()
export class MercadoLivreProvider implements MarketplaceProvider {
  private readonly hostPattern =
    /(^|\.)mercadolivre\.com\.br$|(^|\.)mercadolibre\.com(\.\w+)?$/;

  async generateAffiliateLink({
    productUrl,
    affiliateTag,
  }: AffiliateLinkInput): Promise<AffiliateLinkResult> {
    const url = this.parseUrl(productUrl);

    // Programa de afiliados do Mercado Livre: o identificador do afiliado
    // é acrescentado como parâmetro de rastreio na própria URL do produto
    // — mecanismo oficial e documentado, sem precisar de chamada de API.
    url.searchParams.set('matt_word', affiliateTag);

    return { generatedUrl: url.toString() };
  }

  async validateProductUrl(productUrl: string): Promise<ProductData> {
    const url = this.parseUrl(productUrl);
    const itemId = this.extractItemId(url);

    if (!itemId) {
      throw new BadRequestException(
        'Não foi possível identificar o ID do produto na URL do Mercado Livre',
      );
    }

    // API pública oficial do Mercado Livre — não exige credenciais.
    const response = await fetch(`https://api.mercadolibre.com/items/${itemId}`);
    if (!response.ok) {
      throw new BadRequestException(
        'Produto não encontrado na API do Mercado Livre',
      );
    }

    const item = (await response.json()) as MercadoLivreItem;
    return {
      title: item.title,
      price: item.price,
      currency: item.currency_id,
      imageUrl: item.thumbnail,
      availability: item.status,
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
      throw new BadRequestException('A URL informada não é do Mercado Livre');
    }
    return url;
  }

  private extractItemId(url: URL): string | null {
    const match = (url.pathname + url.search).match(/([A-Z]{3}-?\d{6,})/i);
    return match ? match[1].toUpperCase().replace('-', '') : null;
  }
}
