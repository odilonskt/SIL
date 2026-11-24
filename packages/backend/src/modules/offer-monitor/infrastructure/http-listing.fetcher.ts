import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EgressBlockedError, assertSafeEgressUrl } from '../../shared/http/egress-guard';
import { fetchWithTimeout } from '../../shared/http/fetch-with-timeout';
import {
  ListingFetch,
  ListingFetcher,
  MonitorPolicySource,
  StoreLinkFilter,
} from '../domain/monitor.ports';
import { extractUrls } from '../domain/offer-identity';
import { isAllowedByRobots } from '../domain/robots';

const AGENT_TOKEN = 'SILBot';
const MAX_REDIRECTS = 3;
/** Teto de links brutos lidos de uma página antes do filtro de loja: a página inteira tem de caber nele, não só a vitrine. */
const RAW_LINK_CAP = 5000;
const ROBOTS_MAX_BYTES = 500_000;
const CHALLENGE_SNIFF_BYTES = 20_000;
/** Sinais de desafio anti-robô na própria resposta. Achou, PARA: não há tentativa de passar. */
const CHALLENGE =
  /captcha|cf-challenge|cf-chl|just a moment|attention required|verify you are (a )?human|verifique que (voce|você) (e|é) humano/i;
const BLOCKING_STATUS = new Set([403, 429, 503]);
const REDIRECT_STATUS = new Set([301, 302, 303, 307, 308]);
const READABLE_TYPES = /(text\/html|application\/xhtml|xml|rss|atom|text\/plain)/i;

class FetchStop extends Error {
  constructor(readonly reason: Extract<ListingFetch, { ok: false }>['reason']) {
    super(reason);
  }
}

/**
 * Lê UMA página de listagem (HTML, RSS, Atom, sitemap) e devolve só os links candidatos a oferta. É educado e para ao
 * primeiro sinal de bloqueio: `robots.txt` respeitado, `User-Agent` identificado, `egress-guard` em cada salto,
 * redirect só dentro do mesmo site, tamanho máximo, e 403/429/503 ou desafio de CAPTCHA encerram a leitura. Sem
 * navegador, sem JavaScript, sem cookie, sem rotação de IP, sem tentativa de contornar nada.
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
    try {
      const url = await assertSafeEgressUrl(pageUrl);
      await this.assertRobotsAllow(url);
      const body = await this.readPage(url, this.policy.scan().maxBytes);
      if (CHALLENGE.test(body.slice(0, CHALLENGE_SNIFF_BYTES))) {
        return { ok: false, reason: 'BLOCKED' };
      }
      const links = extractUrls(body.replace(/&amp;/g, '&'), RAW_LINK_CAP)
        .filter((link) => this.filter.isCandidate(link))
        .slice(0, maxUrls);
      return { ok: true, urls: links };
    } catch (error) {
      if (error instanceof FetchStop) {
        return { ok: false, reason: error.reason };
      }
      if (error instanceof EgressBlockedError) {
        return { ok: false, reason: 'UNSAFE_URL' };
      }
      return { ok: false, reason: 'HTTP_ERROR' };
    }
  }

  private get userAgent(): string {
    const site = this.config.get<string>('FRONTEND_URL');
    return site ? `${AGENT_TOKEN}/1.0 (+${site})` : `${AGENT_TOKEN}/1.0`;
  }

  private async assertRobotsAllow(url: URL): Promise<void> {
    let response: Response;
    try {
      response = await this.get(new URL('/robots.txt', url.origin));
    } catch {
      // Não conseguiu ler as regras do site: não lê a página (RFC 9309, indisponível por erro de servidor).
      throw new FetchStop('ROBOTS_DISALLOW');
    }
    if (BLOCKING_STATUS.has(response.status) && response.status !== 503) {
      throw new FetchStop('BLOCKED');
    }
    if (response.status >= 500) {
      throw new FetchStop('ROBOTS_DISALLOW');
    }
    if (response.status >= 400) {
      return; // sem robots.txt: sem regras
    }
    const rules = await this.readText(response, ROBOTS_MAX_BYTES);
    if (!isAllowedByRobots(rules, `${url.pathname}${url.search}`, AGENT_TOKEN)) {
      throw new FetchStop('ROBOTS_DISALLOW');
    }
  }

  private async readPage(url: URL, maxBytes: number): Promise<string> {
    const response = await this.get(url);
    if (BLOCKING_STATUS.has(response.status)) {
      throw new FetchStop('BLOCKED');
    }
    if (!response.ok) {
      throw new FetchStop('HTTP_ERROR');
    }
    if (!READABLE_TYPES.test(response.headers.get('content-type') ?? '')) {
      throw new FetchStop('HTTP_ERROR');
    }
    return this.readText(response, maxBytes);
  }

  /** GET sem seguir redirect sozinho: cada salto passa pelo `egress-guard` e só vale dentro do mesmo site. */
  private async get(first: URL): Promise<Response> {
    let url = first;
    for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
      const response = await fetchWithTimeout(url, {
        redirect: 'manual',
        headers: {
          'User-Agent': this.userAgent,
          Accept:
            'text/html,application/xhtml+xml,application/rss+xml,application/atom+xml,application/xml;q=0.9,text/plain;q=0.5',
        },
      });
      if (!REDIRECT_STATUS.has(response.status)) {
        return response;
      }
      const location = response.headers.get('location');
      void response.body?.cancel();
      const next = location ? new URL(location, url) : null;
      if (next === null || next.hostname !== first.hostname) {
        throw new FetchStop('HTTP_ERROR');
      }
      url = await assertSafeEgressUrl(next.toString());
    }
    throw new FetchStop('HTTP_ERROR');
  }

  /** Lê o corpo até o teto; passou dele, cancela e para (`TOO_LARGE`). */
  private async readText(response: Response, maxBytes: number): Promise<string> {
    const reader = response.body?.getReader();
    if (!reader) {
      return '';
    }
    const decoder = new TextDecoder('utf-8');
    let received = 0;
    let text = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      received += value.byteLength;
      if (received > maxBytes) {
        await reader.cancel();
        throw new FetchStop('TOO_LARGE');
      }
      text += decoder.decode(value, { stream: true });
    }
    return text + decoder.decode();
  }
}
