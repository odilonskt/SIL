import {
  BadRequestException,
  Injectable,
  NotImplementedException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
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
  pictures?: { secure_url: string }[];
  status: string;
}

interface MercadoLivreCredential {
  tag: string;
  clientId?: string;
  clientSecret?: string;
}

// A credencial é o JSON { tag, clientId?, clientSecret? } ou, em registros antigos, só a tag crua.
function readCredential(raw: string | undefined): MercadoLivreCredential {
  if (!raw) return { tag: '' };
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed === 'object' && parsed !== null) {
      const o = parsed as Record<string, unknown>;
      const str = (v: unknown) => (typeof v === 'string' && v ? v : undefined);
      return {
        tag: str(o.tag) ?? '',
        clientId: str(o.clientId),
        clientSecret: str(o.clientSecret),
      };
    }
  } catch {
    // tag crua legada
  }
  return { tag: raw };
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
    url.searchParams.set('matt_word', readCredential(affiliateTag).tag);

    return { generatedUrl: url.toString() };
  }

  async validateProductUrl(productUrl: string, credential?: string): Promise<ProductData> {
    const url = this.parseUrl(productUrl);
    const itemId = this.extractItemId(url);

    // Página de catálogo (/p/MLB...) é outro recurso (/products), cujo formato não foi verificado:
    // dizemos isso em vez de buscar como item e devolver "não encontrado".
    if (/\/p\/[A-Z]{3}\d+/i.test(url.pathname)) {
      throw new NotImplementedException(
        'A prévia de páginas de catálogo do Mercado Livre ainda não está disponível. O link de afiliado continua sendo gerado normalmente',
      );
    }

    if (!itemId) {
      throw new BadRequestException(
        'Não foi possível identificar o ID do produto na URL do Mercado Livre',
      );
    }

    // Conferido em 2026-12-09: a doc oficial (developers.mercadolivre.com.br, "Itens e buscas") usa
    // `Authorization: Bearer ACCESSTOKEN` e, sem token, a API responde 403 (PA_UNAUTHORIZED_RESULT_FROM_POLICIES).
    // Falta um token de aplicativo do SIL (decisão do dono); até lá a prévia diz isso em vez de "não encontrado".
    const headers = await this.authHeaders(readCredential(credential));
    const response = await fetchWithTimeout(`https://api.mercadolibre.com/items/${itemId}`, {
      headers,
    });
    if (response.status === 401 || response.status === 403) {
      const key = this.tokenKey(readCredential(credential));
      if (key) this.tokens.delete(key); // vencido ou revogado: renova na próxima chamada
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
    const description = await this.fetchDescription(itemId, headers);

    return {
      title: item.title,
      externalId: itemId,
      price: item.price,
      // original_price só vem preenchido quando o produto está com desconto
      // ativo — nunca calculamos/inventamos esse valor, só repassamos o que
      // a API oficial informa.
      originalPrice: item.original_price ?? undefined,
      currency: item.currency_id,
      // A miniatura é pequena demais para o cartão.
      imageUrl: item.pictures?.[0]?.secure_url ?? item.thumbnail,
      availability: item.status,
      description,
    };
  }

  // Token do aplicativo do PRÓPRIO usuário (client_credentials, BR-MKT-002: a plataforma não guarda chave de
  // loja), em memória por chave e renovado 60 s antes de vencer. Sem chave do app devolve sem cabeçalho e a
  // API responde 403, tratado acima. O segredo nunca é logado nem devolvido.
  // shortcut: cache por processo, limitado a 500 chaves; com várias réplicas cada uma pede o seu token.
  private readonly tokens = new Map<string, { value: string; expiresAt: number }>();

  private tokenKey({ clientId, clientSecret }: MercadoLivreCredential): string | undefined {
    if (!clientId || !clientSecret) return undefined;
    return `${clientId}:${createHash('sha256').update(clientSecret).digest('hex')}`;
  }

  private async authHeaders(cred: MercadoLivreCredential): Promise<Record<string, string>> {
    const key = this.tokenKey(cred);
    if (!key) return {};

    let token = this.tokens.get(key);
    if (!token || token.expiresAt <= Date.now()) {
      try {
        const res = await fetchWithTimeout('https://api.mercadolibre.com/oauth/token', {
          method: 'POST',
          headers: {
            'content-type': 'application/x-www-form-urlencoded',
            accept: 'application/json',
          },
          body: new URLSearchParams({
            grant_type: 'client_credentials',
            client_id: cred.clientId as string,
            client_secret: cred.clientSecret as string,
          }),
        });
        if (!res.ok) return {};
        const data = (await res.json()) as { access_token?: string; expires_in?: number };
        if (!data.access_token) return {};
        token = {
          value: data.access_token,
          expiresAt: Date.now() + ((data.expires_in ?? 300) - 60) * 1000,
        };
        if (this.tokens.size >= 500) this.tokens.clear();
        this.tokens.set(key, token);
      } catch {
        return {};
      }
    }
    return { authorization: `Bearer ${token.value}` };
  }

  private async fetchDescription(
    itemId: string,
    headers: Record<string, string>,
  ): Promise<string | undefined> {
    try {
      const response = await fetchWithTimeout(
        `https://api.mercadolibre.com/items/${itemId}/description`,
        { headers },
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
