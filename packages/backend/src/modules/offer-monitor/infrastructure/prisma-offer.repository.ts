import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { OfferRepository } from '../domain/monitor.ports';
import { DiscardReason, OfferView, QueuedOfferRecord } from '../domain/monitor.types';

/** Teto de leitura da fila: a política limita a fila a poucas dezenas, isto só impede uma tabela suja de pesar. */
const QUEUE_READ_CAP = 500;

@Injectable()
export class PrismaOfferRepository extends OfferRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async latestSeenAt(monitorId: string, dedupeHash: string): Promise<Date | null> {
    const row = await this.prisma.monitorOffer.findFirst({
      where: { monitorId, dedupeHash, status: { in: ['QUEUED', 'PUBLISHED'] } },
      orderBy: { createdAt: 'desc' },
      select: { createdAt: true },
    });
    return row?.createdAt ?? null;
  }

  async enqueue(
    monitorId: string,
    offer: { dedupeHash: string; url: string; expiresAt: Date },
  ): Promise<void> {
    await this.prisma.monitorOffer.create({
      data: { monitorId, dedupeHash: offer.dedupeHash, url: offer.url, expiresAt: offer.expiresAt },
    });
  }

  listQueued(monitorId: string): Promise<QueuedOfferRecord[]> {
    return this.prisma.monitorOffer.findMany({
      where: { monitorId, status: 'QUEUED' },
      select: { id: true, url: true, createdAt: true, expiresAt: true },
      orderBy: { createdAt: 'asc' },
      take: QUEUE_READ_CAP,
    });
  }

  async discard(ids: readonly string[], reason: DiscardReason): Promise<void> {
    if (ids.length === 0) {
      return;
    }
    await this.prisma.monitorOffer.updateMany({
      where: { id: { in: [...ids] }, status: 'QUEUED' },
      data: { status: 'DISCARDED', discardReason: reason },
    });
  }

  async markPublished(id: string, salesPostId: string, at: Date): Promise<void> {
    await this.prisma.monitorOffer.updateMany({
      where: { id, status: 'QUEUED' },
      data: { status: 'PUBLISHED', salesPostId, publishedAt: at },
    });
  }

  listRecent(monitorId: string, limit: number): Promise<OfferView[]> {
    return this.prisma.monitorOffer.findMany({
      where: { monitorId },
      select: {
        id: true,
        url: true,
        status: true,
        discardReason: true,
        salesPostId: true,
        createdAt: true,
        publishedAt: true,
      },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });
  }

  async countByStatus(monitorId: string, since: Date): Promise<Record<string, number>> {
    const rows = await this.prisma.monitorOffer.groupBy({
      by: ['status'],
      where: { monitorId, createdAt: { gte: since } },
      _count: { _all: true },
    });
    return Object.fromEntries(rows.map((row) => [row.status, row._count._all]));
  }

  async deleteOlderThan(cutoff: Date): Promise<number> {
    const { count } = await this.prisma.monitorOffer.deleteMany({
      where: { createdAt: { lt: cutoff } },
    });
    return count;
  }
}
