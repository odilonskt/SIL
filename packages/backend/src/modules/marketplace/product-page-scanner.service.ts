import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Marketplace } from '../../../generated/prisma/client';
import { politeFetchText } from '../shared/http/polite-fetch';
import { MarketplaceProviderRegistry } from './marketplace-provider.registry';
import { ScannedProduct, extractProductFacts } from './product-page-extract';
import { isScanCdnHost, isScanPageHost } from './product-scan-hosts';

const AGENT_TOKEN = 'SILBot';
const MAX_BYTES = 1_000_000;
const ACCEPT = 'text/html,application/xhtml+xml';
const READABLE_TYPES = /(text\/html|application\/xhtml)/i;
/** Leituras por minuto por LOJA (todos os hosts e usuários dela): educação com o site, em cima da cota do usuário. */
export const SCAN_MAX_PER_MARKETPLACE_PER_MINUTE = 20;
const WINDOW_MS = 60_000;
const MAX_URL_CHARS = 2048;

/** A leitura não aconteceu ou não terminou (limite, bloqueio, robots, rede, tamanho): o resultado não vale cache. */
export class ScanUnavailableError extends Error {
  constructor(readonly reason: string) {
    super(reason);
    this.name = 'ScanUnavailableError';
  }
}

/**
 * Lê a PÁGINA de um produto colado pelo próprio usuário, só para completar a pré-visualização quando a API oficial
 * não trouxe título, preço ou imagem (BR-MON-006: o monitor continua lendo só listagens). Só roda em domínio da loja
 * escolhida: o host tem de passar no `acceptsTargetUrl` do provider E constar, exato, em `PRODUCT_SCAN_HOSTS`
 * (`product-scan-hosts.ts`; loja sem entrada não é lida), e a validação acontece ANTES de qualquer rede. A leitura é a educada de `shared/http/polite-fetch.ts` (robots, para no primeiro bloqueio
 * ou CAPTCHA, sem retry). O conteúdo é não confiável: só dados saem (`product-page-extract.ts`).
 *
 * shortcut: o limite por loja é em memória, por instância (com N réplicas o teto real é N vezes maior); passar para
 * Redis se escalar para mais de uma réplica.
 */
@Injectable()
export class ProductPageScannerService {
  private readonly logger = new Logger(ProductPageScannerService.name);
  private readonly hits = new Map<string, number[]>();

  constructor(
    private readonly registry: MarketplaceProviderRegistry,
    private readonly config: ConfigService,
  ) {}

  /**
   * Lança 400 quando a URL é recusada pela política (antes de qualquer requisição) e `ScanUnavailableError` quando a
   * leitura não aconteceu ou parou (limite, bloqueio, robots, rede). Página lida sem dados úteis devolve `{}`.
   */
  async scan(marketplace: Marketplace, productUrl: string): Promise<Partial<ScannedProduct>> {
    const url = this.assertAllowed(marketplace, productUrl);
    if (!this.takeSlot(marketplace)) {
      this.logger.warn(`Leitura da página adiada em ${marketplace}: RATE_LIMITED`);
      throw new ScanUnavailableError('RATE_LIMITED');
    }
    const site = this.config.get<string>('FRONTEND_URL');
    const page = await politeFetchText(url.toString(), {
      agentToken: AGENT_TOKEN,
      userAgent: site ? `${AGENT_TOKEN}/1.0 (+${site})` : `${AGENT_TOKEN}/1.0`,
      maxBytes: MAX_BYTES,
      accept: ACCEPT,
      readableTypes: READABLE_TYPES,
    });
    if (page.ok === false) {
      this.logger.warn(`Leitura da página parou em ${marketplace}: ${page.reason}`);
      throw new ScanUnavailableError(page.reason);
    }
    try {
      return extractProductFacts(page.body, url, (host) => this.isImageHost(marketplace, host));
    } catch {
      this.logger.warn(`Leitura da página falhou em ${marketplace}: PARSE_ERROR`);
      return {};
    }
  }

  /** Página: o host passa no `acceptsTargetUrl` do provider E está exato em `PRODUCT_SCAN_HOSTS[loja].pages`. */
  private isPageHost(marketplace: Marketplace, host: string): boolean {
    try {
      const provider = this.registry.resolve(marketplace);
      return (
        isScanPageHost(marketplace, host) &&
        provider.acceptsTargetUrl?.(new URL(`https://${host}/`)) === true
      );
    } catch {
      return false; // loja sem provider ou sem lista de domínios: recusa
    }
  }

  /** Imagem: CDN exata de `images` da loja, ou um host que passaria como página. */
  private isImageHost(marketplace: Marketplace, host: string): boolean {
    return isScanCdnHost(marketplace, host) || this.isPageHost(marketplace, host);
  }

  private assertAllowed(marketplace: Marketplace, raw: string): URL {
    const refuse = () =>
      new BadRequestException(
        'Não foi possível ler a página deste link. Use o link oficial da loja escolhida.',
      );
    if (raw.length > MAX_URL_CHARS) {
      throw refuse();
    }
    let url: URL;
    try {
      url = new URL(raw.trim());
    } catch {
      throw refuse();
    }
    if (
      url.protocol !== 'https:' ||
      url.username ||
      url.password ||
      url.port !== '' ||
      !this.isPageHost(marketplace, url.hostname)
    ) {
      throw refuse();
    }
    url.hash = '';
    return url;
  }

  /** Reserva uma leitura na janela de 1 minuto desta loja (só depois da lista de domínios); `false` = passou do teto. */
  private takeSlot(marketplace: Marketplace): boolean {
    const now = Date.now();
    for (const [key, times] of this.hits) {
      if (times.every((t) => now - t >= WINDOW_MS)) {
        this.hits.delete(key); // poda: o mapa só guarda quem leu no último minuto
      }
    }
    const recent = (this.hits.get(marketplace) ?? []).filter((t) => now - t < WINDOW_MS);
    if (recent.length >= SCAN_MAX_PER_MARKETPLACE_PER_MINUTE) {
      this.hits.set(marketplace, recent);
      return false;
    }
    recent.push(now);
    this.hits.set(marketplace, recent);
    return true;
  }
}
