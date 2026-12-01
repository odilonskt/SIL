import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { politeFetchText } from '../../shared/http/polite-fetch';
import {
  ListingFetch,
  ListingFetcher,
  MonitorPolicySource,
  StoreLinkFilter,
} from '../domain/monitor.ports';
import { extractUrls } from '../domain/offer-identity';

const AGENT_TOKEN = 'SILBot';
/** Teto de links brutos lidos de uma página antes do filtro de loja: a página inteira tem de caber nele, não só a vitrine. */
const RAW_LINK_CAP = 5000;
const ACCEPT =
  'text/html,application/xhtml+xml,application/rss+xml,application/atom+xml,application/xml;q=0.9,text/plain;q=0.5';
const READABLE_TYPES = /(text\/html|application\/xhtml|xml|rss|atom|text\/plain)/i;

/**
 * Lê UMA página de listagem (HTML, RSS, Atom, sitemap) e devolve só os links candidatos a oferta. A leitura educada
 * (robots.txt, egress-guard, mesmo site, teto de bytes, para em 403/429/503 e CAPTCHA) fica em
 * `shared/http/polite-fetch.ts`. O monitor lê só listagens, nunca página de produto de loja (BR-MON-006).
 */
@Injectable()
export class HttpListingFetcher extends ListingFetcher {
  constructor(
    private readonly config: ConfigService,
    private readonly filter: StoreLinkFilter,
    private readonly policy: MonitorPolicySource,
  ) {
    super();
  }

  async fetchLinks(pageUrl: string, maxUrls: number): Promise<ListingFetch> {
    const page = await politeFetchText(pageUrl, {
      agentToken: AGENT_TOKEN,
      userAgent: this.userAgent,
      maxBytes: this.policy.scan().maxBytes,
      accept: ACCEPT,
      readableTypes: READABLE_TYPES,
    });
    if (page.ok === false) {
      return page;
    }
    try {
      const urls = extractUrls(page.body.replace(/&amp;/g, '&'), RAW_LINK_CAP)
        .filter((link) => this.filter.isCandidate(link))
        .slice(0, maxUrls);
      return { ok: true, urls };
    } catch {
      return { ok: false, reason: 'HTTP_ERROR' };
    }
  }

  private get userAgent(): string {
    const site = this.config.get<string>('FRONTEND_URL');
    return site ? `${AGENT_TOKEN}/1.0 (+${site})` : `${AGENT_TOKEN}/1.0`;
  }
}
