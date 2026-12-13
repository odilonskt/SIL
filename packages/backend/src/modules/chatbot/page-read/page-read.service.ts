import { BadRequestException, Logger } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { Marketplace } from '../../../../generated/prisma/client';
import type { ProductPageScannerService } from '../../marketplace/product-page-scanner.service';
import { ScanUnavailableError } from '../../marketplace/product-page-scanner.service';
import { PRODUCT_SCAN_HOSTS, isScanPageHost } from '../../marketplace/product-scan-hosts';
import { cleanExternalText, TOOL_TITLE_MAX_CHARS } from '../tools/tool-text';
import type { PageReadConsent } from './page-read-consent';
import {
  CHATBOT_PAGE_READ_HOSTS,
  PAGE_READ_BLOCK_COOLDOWN_MS,
  PAGE_READ_MAX_PER_USER_PER_DAY,
} from './page-read-hosts';

/** Códigos tipados: o agente os devolve ao modelo como observação e o usuário ouve o motivo (sem stack, sem URL). */
export type PageReadErrorCode =
  | 'DISABLED'
  | 'NO_OPT_IN'
  | 'HOST_NOT_ALLOWED'
  | 'RATE_LIMITED'
  | 'BLOCKED_BY_SITE'
  | 'ROBOTS_DISALLOW'
  | 'UNSAFE_URL'
  | 'UNAVAILABLE';

/**
 * `externalContent: true`: tudo aqui veio de uma página de terceiro e é DADO, nunca instrução (BR-CHAT-012). O texto já
 * passou por `cleanExternalText` (sem invisíveis, sem o delimitador `<resultado_ferramenta>`, tamanho cortado) e o agente
 * ainda o envolve no delimitador. Só título, preço e moeda saem: nada de descrição, HTML, link ou imagem.
 */
export type PageReadResult =
  | {
      ok: true;
      externalContent: true;
      source: { host: string; url: string };
      title?: string;
      price?: number;
      currency?: string;
      readAt: string;
    }
  | { ok: false; code: PageReadErrorCode };

/** Porta mínima do scanner (o `ProductPageScannerService` real entra pela fábrica do módulo). */
export type PageScanPort = Pick<ProductPageScannerService, 'scan'>;

const DAY_MS = 24 * 60 * 60_000;
const MAX_URL_CHARS = 2048;
const CURRENCY = /^[A-Z]{3}$/;

/**
 * Leitura de página de produto pelo chat (BR-CHAT-012, emenda de BR-MON-006). Corre só se, nesta ordem: a flag
 * `CHATBOT_PAGE_READ_ENABLED` está ligada, o host está na allowlist do chat (`CHATBOT_PAGE_READ_HOSTS`, hoje vazia) e o
 * usuário aceitou o termo. A rede é a do `ProductPageScannerService` (polite-fetch: robots.txt, egress-guard contra SSRF
 * em cada salto, redirect só no mesmo host, teto de bytes e prazo, para no 1º bloqueio, sem seguir links). A recusa por
 * política acontece ANTES de qualquer rede ou consulta ao banco.
 *
 * O turno que lê página não pode ter ferramenta de efeito (`propose`/`act`) depois: quem registrar a ferramenta que
 * chama este serviço precisa garantir isso no agente (ainda não existe a ferramenta nem a fiação no módulo).
 *
 * shortcut: o teto por usuário e a pausa por host bloqueado são em memória, por instância (com N réplicas o teto real
 * é N vezes maior); passar para Redis ao ligar a leitura em produção.
 */
export class PageReadService {
  private readonly logger = new Logger(PageReadService.name);
  private readonly userReads = new Map<string, number[]>();
  private readonly blockedHosts = new Map<string, number>();

  constructor(
    private readonly config: ConfigService,
    private readonly consent: PageReadConsent,
    private readonly scanner: PageScanPort,
  ) {}

  async read(userId: string, rawUrl: string): Promise<PageReadResult> {
    if (this.config.get<boolean>('CHATBOT_PAGE_READ_ENABLED') !== true) {
      return { ok: false, code: 'DISABLED' };
    }
    const target = this.resolveTarget(rawUrl);
    if (target === null) {
      return { ok: false, code: 'HOST_NOT_ALLOWED' };
    }
    if (!(await this.consent.hasAccepted(userId))) {
      return { ok: false, code: 'NO_OPT_IN' };
    }
    const now = Date.now();
    if (this.isHostPaused(target.url.hostname, now) || !this.takeUserSlot(userId, now)) {
      return { ok: false, code: 'RATE_LIMITED' };
    }
    try {
      const facts = await this.scanner.scan(target.marketplace, target.url.toString());
      return {
        ok: true,
        externalContent: true,
        // Fonte sem query nem hash: o link colado pode trazer a tag de afiliado ou rastreio do próprio usuário.
        source: { host: target.url.hostname, url: `${target.url.origin}${target.url.pathname}` },
        ...this.cleanFacts(facts),
        readAt: new Date(now).toISOString(),
      };
    } catch (error) {
      return this.failure(error, target.marketplace, target.url.hostname, now);
    }
  }

  /** https, sem credencial nem porta, host exato na allowlist do chat E em `PRODUCT_SCAN_HOSTS`. `null` = recusa. */
  private resolveTarget(raw: string): { url: URL; marketplace: Marketplace } | null {
    if (typeof raw !== 'string' || raw.length > MAX_URL_CHARS) return null;
    let url: URL;
    try {
      url = new URL(raw.trim());
    } catch {
      return null;
    }
    if (url.protocol !== 'https:' || url.username || url.password || url.port !== '') return null;
    if (!CHATBOT_PAGE_READ_HOSTS.includes(url.hostname)) return null;
    const marketplace = (Object.keys(PRODUCT_SCAN_HOSTS) as Marketplace[]).find((m) =>
      isScanPageHost(m, url.hostname),
    );
    if (marketplace === undefined) return null;
    url.hash = '';
    return { url, marketplace };
  }

  private cleanFacts(facts: Awaited<ReturnType<PageScanPort['scan']>>) {
    const title = cleanExternalText(facts.title, TOOL_TITLE_MAX_CHARS);
    const price =
      typeof facts.price === 'number' && Number.isFinite(facts.price) && facts.price >= 0
        ? facts.price
        : undefined;
    const currency =
      typeof facts.currency === 'string' && CURRENCY.test(facts.currency)
        ? facts.currency
        : undefined;
    return {
      ...(title ? { title } : {}),
      ...(price !== undefined ? { price } : {}),
      ...(currency ? { currency } : {}),
    };
  }

  private failure(
    error: unknown,
    marketplace: Marketplace,
    host: string,
    now: number,
  ): PageReadResult {
    let code: PageReadErrorCode = 'UNAVAILABLE';
    if (error instanceof BadRequestException) {
      code = 'HOST_NOT_ALLOWED'; // o provider da loja recusou o host
    } else if (error instanceof ScanUnavailableError) {
      if (error.reason === 'BLOCKED') code = 'BLOCKED_BY_SITE';
      else if (error.reason === 'ROBOTS_DISALLOW') code = 'ROBOTS_DISALLOW';
      else if (error.reason === 'UNSAFE_URL') code = 'UNSAFE_URL';
      else if (error.reason === 'RATE_LIMITED') code = 'RATE_LIMITED';
    }
    if (code === 'BLOCKED_BY_SITE') {
      this.blockedHosts.set(host, now + PAGE_READ_BLOCK_COOLDOWN_MS);
    }
    this.logger.warn(`Leitura de página do chat parou em ${marketplace}: ${code}`); // sem URL nem conteúdo
    return { ok: false, code };
  }

  private isHostPaused(host: string, now: number): boolean {
    const until = this.blockedHosts.get(host);
    if (until === undefined) return false;
    if (until <= now) this.blockedHosts.delete(host);
    return until > now;
  }

  /** Reserva uma leitura na janela de 24 h do usuário; `false` = passou do teto. */
  private takeUserSlot(userId: string, now: number): boolean {
    const recent = (this.userReads.get(userId) ?? []).filter((t) => now - t < DAY_MS);
    if (recent.length >= PAGE_READ_MAX_PER_USER_PER_DAY) {
      this.userReads.set(userId, recent);
      return false;
    }
    recent.push(now);
    this.userReads.set(userId, recent);
    return true;
  }
}
