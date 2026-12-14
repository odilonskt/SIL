import { Injectable } from '@nestjs/common';
import { MarketplaceProviderRegistry } from '../../marketplace/marketplace-provider.registry';
import { assertSafeEgressUrl } from '../../shared/http/egress-guard';
import { fetchWithTimeout } from '../../shared/http/fetch-with-timeout';
import { ShortLinkResolver } from '../domain/monitor.ports';

const MAX_REDIRECTS = 3;
const REDIRECT_STATUS = new Set([301, 302, 303, 307, 308]);

/**
 * Descobre a loja de um link encurtado seguindo os redirects (no máximo 3, cada um pelo `egress-guard`). PARA assim
 * que o destino é uma loja que algum provider reconhece e devolve essa URL SEM requisitá-la: a página da loja nunca
 * é baixada, então não há CAPTCHA para contornar. Qualquer erro ou resposta inesperada vira `null`.
 */
@Injectable()
export class HttpShortLinkResolver extends ShortLinkResolver {
  constructor(private readonly registry: MarketplaceProviderRegistry) {
    super();
  }

  async resolve(raw: string): Promise<string | null> {
    try {
      let url = await assertSafeEgressUrl(raw);
      for (let hop = 0; hop < MAX_REDIRECTS; hop += 1) {
        const response = await fetchWithTimeout(url, {
          redirect: 'manual',
          headers: { 'User-Agent': 'SILBot/1.0' },
          egress: 'public-only',
          maxBytes: 64 * 1024,
        });
        void response.body?.cancel();
        const location = REDIRECT_STATUS.has(response.status)
          ? response.headers.get('location')
          : null;
        if (location === null) {
          return null;
        }
        const next = new URL(location, url);
        if (this.registry.detect(next) !== null) {
          return next.toString();
        }
        url = await assertSafeEgressUrl(next.toString());
      }
      return null;
    } catch {
      return null;
    }
  }
}
