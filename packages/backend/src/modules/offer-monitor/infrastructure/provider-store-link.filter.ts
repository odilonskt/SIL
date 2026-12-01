import { Injectable } from '@nestjs/common';
import { MarketplaceProviderRegistry } from '../../marketplace/marketplace-provider.registry';
import { StoreLinkFilter } from '../domain/monitor.ports';
import { isShortLinkHost } from '../domain/short-links';

/** Candidato a oferta = loja que algum provider reconhece pelo host, ou encurtador conhecido. Barra o resto. */
@Injectable()
export class ProviderStoreLinkFilter extends StoreLinkFilter {
  constructor(private readonly registry: MarketplaceProviderRegistry) {
    super();
  }

  isCandidate(raw: string): boolean {
    try {
      const url = new URL(raw);
      return isShortLinkHost(url.hostname) || this.registry.detect(url) !== null;
    } catch {
      return false;
    }
  }
}
