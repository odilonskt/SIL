import { Marketplace } from '../../../generated/prisma/client';

/** Query params de rastreio que não mudam o produto: ficam fora da chave do cache. */
const TRACKING_PARAM = /^(utm_|fbclid$|gclid$|ref$|ref_$|tag$)/i;

/**
 * Chave canônica `(marketplace, URL)`: host em minúsculas, sem hash, sem barra final,
 * sem params de rastreio e com os demais params ordenados. URL não parseável vira a
 * própria string (o provider vai recusá-la depois).
 */
export function previewCacheKey(marketplace: Marketplace, rawUrl: string): string {
  try {
    const url = new URL(rawUrl.trim());
    url.hash = '';
    for (const key of [...url.searchParams.keys()]) {
      if (TRACKING_PARAM.test(key)) url.searchParams.delete(key);
    }
    url.searchParams.sort();
    const path = url.pathname.length > 1 ? url.pathname.replace(/\/+$/, '') : url.pathname;
    return `${marketplace}|${url.protocol}//${url.host.toLowerCase()}${path}${url.search}`;
  } catch {
    return `${marketplace}|${rawUrl.trim()}`;
  }
}

/**
 * Cache em memória, com TTL e teto de entradas, de dados PÚBLICOS de produto (iguais para
 * qualquer usuário). Por instância: serve para não repetir a chamada ao provider em rajada
 * (#79, #209); entre instâncias a cota por usuário continua sendo a proteção.
 */
export class PreviewCache<T> {
  private readonly entries = new Map<string, { value: T; expiresAt: number }>();

  constructor(
    private readonly ttlMs: number,
    private readonly maxEntries: number,
    private readonly now: () => number = Date.now,
  ) {}

  get(key: string): T | undefined {
    const entry = this.entries.get(key);
    if (!entry) return undefined;
    if (entry.expiresAt <= this.now()) {
      this.entries.delete(key);
      return undefined;
    }
    return entry.value;
  }

  set(key: string, value: T): void {
    this.entries.delete(key);
    if (this.entries.size >= this.maxEntries) {
      const oldest = this.entries.keys().next().value;
      if (oldest !== undefined) this.entries.delete(oldest);
    }
    this.entries.set(key, { value, expiresAt: this.now() + this.ttlMs });
  }
}
