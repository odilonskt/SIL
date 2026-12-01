import { Marketplace } from '../../../generated/prisma/client';
import { ProductData } from '../marketplace/interfaces/marketplace-provider.interface';

export const PRODUCT_LOOKUP_TTL_MS = 5 * 60_000;
export const PRODUCT_LOOKUP_MAX_ENTRIES = 500;

interface Entry {
  expiresAt: number;
  value: Promise<ProductData>;
}

/**
 * Cache curto em memória dos dados oficiais do produto, por (marketplace, URL canônica). Evita repetir a chamada
 * externa (com as credenciais da plataforma) para a mesma URL enquanto a cota de preview (#375) não existe.
 * Só guarda sucesso; chamadas simultâneas da mesma URL compartilham a mesma promise. Os dados são públicos do
 * produto (nada do usuário), então o compartilhamento entre usuários é seguro; a checagem de tag vem antes.
 */
export class ProductLookupCache {
  private readonly entries = new Map<string, Entry>();

  constructor(
    private readonly ttlMs: number = PRODUCT_LOOKUP_TTL_MS,
    private readonly maxEntries: number = PRODUCT_LOOKUP_MAX_ENTRIES,
  ) {}

  /** Sem fragmento e com a query ordenada: variações triviais da mesma URL caem na mesma chave. */
  static keyFor(marketplace: Marketplace, url: URL): string {
    const canonical = new URL(url.toString());
    canonical.hash = '';
    canonical.searchParams.sort();
    return `${marketplace}|${canonical.toString()}`;
  }

  get(key: string, loader: () => Promise<ProductData>): Promise<ProductData> {
    const now = Date.now();
    const hit = this.entries.get(key);
    if (hit && hit.expiresAt > now) {
      return hit.value;
    }
    this.entries.delete(key);
    this.evict(now);

    const value = loader();
    this.entries.set(key, { expiresAt: now + this.ttlMs, value });
    value.catch(() => {
      // Falha não fica em cache: a próxima chamada tenta de novo.
      if (this.entries.get(key)?.value === value) {
        this.entries.delete(key);
      }
    });
    return value;
  }

  private evict(now: number): void {
    if (this.entries.size < this.maxEntries) {
      return;
    }
    for (const [key, entry] of this.entries) {
      if (entry.expiresAt <= now) {
        this.entries.delete(key);
      }
    }
    while (this.entries.size >= this.maxEntries) {
      const oldest = this.entries.keys().next();
      if (oldest.done) break;
      this.entries.delete(oldest.value);
    }
  }
}
