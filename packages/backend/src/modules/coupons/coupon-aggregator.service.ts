import { BadRequestException, Injectable, NotImplementedException } from '@nestjs/common';
import { CouponProviderKey, Marketplace } from '../../../generated/prisma/client';
import { MarketplaceProviderRegistry } from '../marketplace/marketplace-provider.registry';
import { CredentialCryptoService } from '../shared/crypto/credential-crypto.service';
import { PrismaService } from '../shared/prisma/prisma.service';
import { AwinCouponAdapter } from './providers/awin-coupon.adapter';
import {
  CouponProviderAdapter,
  CouponProviderError,
  ProviderCoupon,
} from './providers/coupon-provider.adapter';

// shortcut: teto de páginas por execução; um catálogo maior fica parcial (e nada é removido) até haver paginação
// incremental.
const MAX_PAGES = 50;

interface SyncCounts {
  fetched: number;
  imported: number;
  updated: number;
  skipped: number;
  removed: number;
}

/** Importa as ofertas dos provedores para o banco. O dashboard só lê o banco, nunca a API externa. */
@Injectable()
export class CouponAggregatorService {
  private readonly adapters: ReadonlyMap<CouponProviderKey, CouponProviderAdapter>;

  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CredentialCryptoService,
    private readonly registry: MarketplaceProviderRegistry,
    awin: AwinCouponAdapter,
  ) {
    this.adapters = new Map([[awin.key, awin]]);
  }

  async sync(key: CouponProviderKey): Promise<SyncCounts> {
    const adapter = this.adapters.get(key);
    if (!adapter) throw new BadRequestException('Provedor sem API de cupons disponível');
    const provider = await this.prisma.couponProvider.findUnique({ where: { key } });
    if (!provider?.enabled || !provider.credential) {
      throw new BadRequestException('Provedor de cupons não configurado');
    }

    const startedAt = new Date();
    const log = await this.prisma.couponSyncLog.create({
      data: { providerId: provider.id, startedAt },
    });
    const counts: SyncCounts = { fetched: 0, imported: 0, updated: 0, skipped: 0, removed: 0 };

    try {
      const credential = this.crypto.decrypt(provider.credential);
      const pause = 60_000 / adapter.getRateLimitInfo().callsPerMinute;
      const seen = new Set<string>();
      let complete = false;

      for (let page = 1; page <= MAX_PAGES; page++) {
        if (page > 1) await this.sleep(pause);
        const result = await adapter.fetchCoupons(credential, page);
        const fresh = result.coupons.filter((c) => {
          if (seen.has(c.externalId)) return false;
          seen.add(c.externalId);
          return true;
        });
        await this.save(provider.id, fresh, startedAt, counts);
        counts.fetched += result.received;
        counts.skipped += result.received - fresh.length;
        if (!result.hasMore) {
          complete = true;
          break;
        }
        // Página repetida (a API ignorou `page`): para aqui, sem remover nada.
        if (result.coupons.length > 0 && fresh.length === 0) break;
      }

      // Itens recebidos e nenhum reconhecido é mudança de formato, não catálogo vazio: nada é removido.
      if (counts.fetched > 0 && seen.size === 0) {
        throw new CouponProviderError('Nenhuma oferta reconhecida na resposta; nada foi removido');
      }

      if (complete) {
        const { count } = await this.prisma.coupon.updateMany({
          where: { providerId: provider.id, removedAt: null, lastValidatedAt: { lt: startedAt } },
          data: { removedAt: startedAt },
        });
        counts.removed = count;
      }

      await this.finish(log.id, provider.id, 'SUCCESS', counts, null);
      return counts;
    } catch (error) {
      const message =
        error instanceof CouponProviderError ? error.message : 'Falha ao sincronizar o provedor';
      await this.finish(log.id, provider.id, 'FAILED', counts, message);
      throw error;
    }
  }

  private async save(
    providerId: string,
    coupons: ProviderCoupon[],
    seenAt: Date,
    counts: SyncCounts,
  ): Promise<void> {
    if (coupons.length === 0) return;
    const known = await this.prisma.coupon.findMany({
      where: { providerId, externalId: { in: coupons.map((c) => c.externalId) } },
      select: { externalId: true },
    });
    const existing = new Set(known.map((c) => c.externalId));

    for (const { externalId, url, ...facts } of coupons) {
      const data = {
        ...facts,
        targetUrl: url,
        marketplace: this.marketplaceFor(url),
        lastValidatedAt: seenAt,
        removedAt: null,
      };
      // `status` fica de fora do update: a pausa feita pelo admin sobrevive à sincronização.
      await this.prisma.coupon.upsert({
        where: { providerId_externalId: { providerId, externalId } },
        create: { ...data, providerId, externalId, kind: 'OTHER', importedAt: seenAt },
        update: data,
      });
      if (existing.has(externalId)) counts.updated++;
      else counts.imported++;
    }
  }

  /** A loja do SIL que aceita o endereço; sem nenhuma, a Awin genérica. */
  private marketplaceFor(rawUrl: string): Marketplace {
    const url = new URL(rawUrl);
    for (const marketplace of Object.values(Marketplace)) {
      if (marketplace === 'AWIN_OUTRAS') continue;
      try {
        if (this.registry.resolve(marketplace).acceptsTargetUrl?.(url)) return marketplace;
      } catch (error) {
        if (!(error instanceof NotImplementedException)) throw error;
      }
    }
    return 'AWIN_OUTRAS';
  }

  private async finish(
    logId: string,
    providerId: string,
    status: 'SUCCESS' | 'FAILED',
    counts: SyncCounts,
    error: string | null,
  ): Promise<void> {
    const now = new Date();
    await this.prisma.couponSyncLog.update({
      where: { id: logId },
      data: { ...counts, status, error, finishedAt: now },
    });
    await this.prisma.couponProvider.update({
      where: { id: providerId },
      data: {
        status: status === 'SUCCESS' ? 'CONNECTED' : 'ERROR',
        lastError: error,
        ...(status === 'SUCCESS' && { lastSyncAt: now }),
      },
    });
  }

  protected sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}
