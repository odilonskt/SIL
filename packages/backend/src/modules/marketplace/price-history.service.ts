import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Marketplace } from '../../../generated/prisma/client';
import { PrismaService } from '../shared/prisma/prisma.service';
import { ProductData } from './interfaces/marketplace-provider.interface';
import { verifiedReferencePrice } from './verified-discount';

@Injectable()
export class PriceHistoryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  /**
   * Grava o preço visto na API oficial e devolve o produto com `originalPrice` só quando o desconto se sustenta no
   * nosso histórico. Chamar apenas com dado de `validateProductUrl`, nunca de página lida ou digitado pelo usuário: o
   * histórico é compartilhado entre usuários.
   */
  async verify(marketplace: Marketplace, product: ProductData): Promise<ProductData> {
    const { originalPrice, ...unverified } = product;
    const { externalId, price, currency } = product;
    if (!externalId || !currency || price === undefined || !(price > 0)) return unverified;

    const rules = {
      windowDays: this.config.get<number>('PRICE_HISTORY_WINDOW_DAYS') ?? 30,
      minHistoryDays: this.config.get<number>('PRICE_HISTORY_MIN_DAYS') ?? 7,
      minMarginPercent: this.config.get<number>('PRICE_DISCOUNT_MIN_MARGIN_PERCENT') ?? 5,
    };
    const now = new Date();
    const key = { marketplace, externalId, currency };
    const history = await this.prisma.productPriceSnapshot.findMany({
      where: {
        ...key,
        lastSeenAt: { gte: new Date(now.getTime() - rules.windowDays * 86_400_000) },
      },
      orderBy: { capturedAt: 'asc' },
      select: { id: true, price: true, capturedAt: true, lastSeenAt: true },
    });

    const last = history.at(-1);
    if (last && last.price === price) {
      // Preço igual não cria linha: só registra que ainda vale.
      last.lastSeenAt = now;
      await this.prisma.productPriceSnapshot.update({
        where: { id: last.id },
        data: { lastSeenAt: now },
      });
    } else {
      await this.prisma.productPriceSnapshot.create({
        data: { ...key, price, originalPrice, capturedAt: now, lastSeenAt: now },
      });
    }

    const reference = verifiedReferencePrice(history, price, originalPrice, now, rules);
    return reference === null ? unverified : { ...unverified, originalPrice: reference };
  }
}
