import { BadRequestException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { Marketplace } from '../../../../generated/prisma/client';
import { fetchWithTimeout } from '../../shared/http/fetch-with-timeout';
import {
  AffiliateLinkInput,
  AffiliateLinkResult,
  MarketplaceProvider,
  ProductData,
} from '../interfaces/marketplace-provider.interface';

interface MercadoLivreItem {
  title: string;
  price: number;
  original_price: number | null;
  currency_id: string;
  thumbnail: string;
  status: string;
}

interface MercadoLivreDescription {
  plain_text?: string;
  text?: string;
}

@Injectable()
export class MercadoLivreProvider implements MarketplaceProvider {
  static readonly marketplace: Marketplace = 'MERCADO_LIVRE';

  // Lista fechada de sufixos dos sites do Mercado Livre (`mercadolibre.com` e `mercadolibre.com.<país>`):
  // um sufixo qualquer (`mercadolibre.com.xyz`) não é do Mercado Livre e viraria redirect aberto no `/r/:id`.
  private readonly hostPattern =
    /(^|\.)mercadolivre\.com\.br$|(^|\.)mercadolibre\.com(\.(br|ar|mx|co|cl|pe|uy|ve|ec|bo|py|cr|do|gt|hn|ni|pa|sv))?$/;

  acceptsTargetUrl(url: URL): boolean {
    return this.hostPattern.test(url.hostname);
  }

  async generateAffiliateLink({
    productUrl,
    affiliateTag,
  }: AffiliateLinkInput): Promise<AffiliateLinkResult> {
    const url = this.parseUrl(productUrl);

    // Programa de afiliados do Mercado Livre: o identificador do afiliado
    // é acrescentado como parâmetro de rastreio na própria URL do produto,
    // sem chamada de API. NÃO VERIFICADO na documentação oficial (as páginas do
    // programa exigem login): confirmar `matt_word` antes de prometer isso ao usuário.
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

    // Conferido em 2026-12-09: a doc oficial (developers.mercadolivre.com.br, "Itens e buscas") usa
    // `Authorization: Bearer ACCESSTOKEN` e, sem token, a API responde 403 (PA_UNAUTHORIZED_RESULT_FROM_POLICIES).
    // Falta um token de aplicativo do SIL (decisão do dono); até lá a prévia diz isso em vez de "não encontrado".
    const response = await fetchWithTimeout(`https://api.mercadolibre.com/items/${itemId}`);
    if (response.status === 401 || response.status === 403) {
      throw new ServiceUnavailableException(
        'A prévia de produtos do Mercado Livre ainda não está disponível: a API exige um token de aplicativo. O link de afiliado continua sendo gerado normalmente',
      );
    }
    if (!response.ok) {
      throw new BadRequestException('Produto não encontrado na API do Mercado Livre');
    }

    const item = (await response.json()) as MercadoLivreItem;

    // Descrição vem de um endpoint separado na API do ML — busca best-effort:
    // se falhar ou vier vazio, o resto do preview continua funcionando normal.
    const description = await this.fetchDescription(itemId);

    return {
      title: item.title,
      price: item.price,
      // original_price só vem preenchido quando o produto está com desconto
      // ativo — nunca calculamos/inventamos esse valor, só repassamos o que
      // a API oficial informa.
      originalPrice: item.original_price ?? undefined,
      currency: item.currency_id,
      imageUrl: item.thumbnail,
      availability: item.status,
      description,
    };
  }

  private async fetchDescription(itemId: string): Promise<string | undefined> {
    try {
      const response = await fetchWithTimeout(
        `https://api.mercadolibre.com/items/${itemId}/description`,
      );
      if (!response.ok) return undefined;

      const data = (await response.json()) as MercadoLivreDescription;
      return data.plain_text || data.text || undefined;
    } catch {
      return undefined;
    }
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
