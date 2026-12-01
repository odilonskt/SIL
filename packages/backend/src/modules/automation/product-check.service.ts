import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MarketplaceProviderRegistry } from '../marketplace/marketplace-provider.registry';
import { MarketplaceTagsService } from '../marketplace/marketplace-tags.service';
import { PrismaService } from '../shared/prisma/prisma.service';

export const PRODUCT_UNAVAILABLE_MESSAGE = 'Produto indisponível no marketplace';
export const PRODUCT_PRICE_UP_MESSAGE =
  'O preço do produto subiu no marketplace. Atualize o produto e gere um novo post';

/** Valores de `availability` (em minúsculas) que os providers usam para produto que não dá para comprar. */
const UNAVAILABLE_STATES: ReadonlySet<string> = new Set([
  'out_of_stock',
  'sold_out',
  'unavailable',
  'inactive',
  'expired',
  'paused',
  'closed',
]);

/**
 * Conferência de preço e disponibilidade antes de publicar (#555), uma vez por post. **Falha aberta**: provider que
 * não devolve dados, marketplace sem provider, erro, 429 ou timeout resultam em `null` (publica como sempre).
 * Só usa a API oficial do provider; não grava corpo de resposta de terceiros, só mensagens fixas nossas.
 */
@Injectable()
export class ProductCheckService {
  private readonly logger = new Logger(ProductCheckService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly registry: MarketplaceProviderRegistry,
    private readonly config: ConfigService,
    private readonly tags: MarketplaceTagsService,
  ) {}

  /** Mensagem fixa do motivo para NÃO publicar, ou `null` quando pode publicar (inclusive "não conferido"). */
  async blockReason(userId: string, affiliateLinkId: string | null): Promise<string | null> {
    if (!affiliateLinkId || this.config.get<string>('PRODUCT_CHECK_ENABLED', 'true') !== 'true') {
      return null;
    }
    try {
      const link = await this.prisma.affiliateLink.findFirst({
        where: { id: affiliateLinkId, userId },
        select: { marketplace: true, input: true, product: { select: { price: true } } },
      });
      if (!link) {
        return null;
      }
      const credential = await this.tags.getDecryptedTag(userId, link.marketplace);
      const data = await this.withTimeout(
        this.registry
          .resolve(link.marketplace)
          .validateProductUrl(link.input, credential ?? undefined),
      );

      if (data.availability && UNAVAILABLE_STATES.has(data.availability.toLowerCase())) {
        return PRODUCT_UNAVAILABLE_MESSAGE;
      }
      const reference = link.product?.price;
      if (typeof data.price === 'number' && typeof reference === 'number' && reference > 0) {
        const tolerance = this.config.get<number>('PRODUCT_PRICE_TOLERANCE_PERCENT', 5);
        if (data.price > reference * (1 + tolerance / 100)) {
          return PRODUCT_PRICE_UP_MESSAGE;
        }
      }
      return null;
    } catch {
      // Não conferido: nada de corpo nem erro de terceiro no log, só o fato.
      this.logger.warn(`Produto do link ${affiliateLinkId} não conferido; publicando como sempre`);
      return null;
    }
  }

  private withTimeout<T>(promise: Promise<T>): Promise<T> {
    const ms = this.config.get<number>('PRODUCT_CHECK_TIMEOUT_MS', 4000);
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('timeout')), ms);
    });
    return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
  }
}
