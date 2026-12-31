import { Injectable } from '@nestjs/common';
import { Prisma } from '../../../../generated/prisma/client';
import { MAX_LIST_ITEMS } from '../../shared/pagination/max-list-items';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { groupCore, isSameGroup } from '../domain/group-id';
import { BreakerResult } from '../domain/monitor-health';
import { MonitorRepository } from '../domain/monitor.ports';
import {
  Monitor,
  MonitorSource,
  MonitorStatus,
  NewMonitor,
  SourceStatus,
} from '../domain/monitor.types';

// `select` explícito em toda consulta: o monitor nunca devolve mais do que o domínio precisa.
const SOURCE_SELECT = {
  id: true,
  kind: true,
  groupId: true,
  url: true,
  status: true,
  lastError: true,
  lastRunAt: true,
} as const;

const MONITOR_SELECT = {
  id: true,
  userId: true,
  name: true,
  status: true,
  destinationConnectionId: true,
  intervalSeconds: true,
  windowStartHour: true,
  windowEndHour: true,
  minDiscountPct: true,
  keywords: true,
  stores: true,
  consecutiveFailures: true,
  lastTickAt: true,
  createdAt: true,
  destination: { select: { platform: true } },
  sources: { select: SOURCE_SELECT, orderBy: { createdAt: 'asc' } },
} satisfies Prisma.OfferMonitorSelect;

type MonitorRow = Prisma.OfferMonitorGetPayload<{ select: typeof MONITOR_SELECT }>;

function toMonitor(row: MonitorRow): Monitor {
  const { destination, sources, ...rest } = row;
  return {
    ...rest,
    destinationPlatform: destination.platform,
    sources: sources satisfies MonitorSource[],
  };
}

/** Escopo do dono sempre explícito: `undefined` no `where` do Prisma é ignorado e viraria "todos". */
function assertScope(userId: string, id: string): void {
  if (!userId || !id) {
    throw new Error('userId e id são obrigatórios');
  }
}

@Injectable()
export class PrismaMonitorRepository extends MonitorRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async create(input: NewMonitor): Promise<Monitor> {
    const row = await this.prisma.offerMonitor.create({
      data: {
        userId: input.userId,
        name: input.name,
        status: 'ACTIVE',
        destinationConnectionId: input.destinationConnectionId,
        intervalSeconds: input.intervalSeconds,
        windowStartHour: input.windowStartHour,
        windowEndHour: input.windowEndHour,
        minDiscountPct: input.minDiscountPct,
        keywords: input.keywords,
        stores: input.stores as Prisma.OfferMonitorCreateInput['stores'],
        sources: {
          create: input.sources.map((s) => ({ kind: s.kind, groupId: s.groupId, url: s.url })),
        },
      },
      select: MONITOR_SELECT,
    });
    return toMonitor(row);
  }

  async listByUser(userId: string): Promise<Monitor[]> {
    const rows = await this.prisma.offerMonitor.findMany({
      where: { userId },
      select: MONITOR_SELECT,
      orderBy: { createdAt: 'desc' },
      take: MAX_LIST_ITEMS,
    });
    return rows.map(toMonitor);
  }

  async findOwned(userId: string, id: string): Promise<Monitor | null> {
    assertScope(userId, id);
    const row = await this.prisma.offerMonitor.findFirst({
      where: { id, userId },
      select: MONITOR_SELECT,
    });
    return row ? toMonitor(row) : null;
  }

  countByUser(userId: string): Promise<number> {
    return this.prisma.offerMonitor.count({ where: { userId } });
  }

  async setStatus(userId: string, id: string, status: MonitorStatus): Promise<boolean> {
    assertScope(userId, id);
    const { count } = await this.prisma.offerMonitor.updateMany({
      where: { id, userId },
      data: { status, ...(status === 'ACTIVE' ? { consecutiveFailures: 0 } : {}) },
    });
    return count > 0;
  }

  async remove(userId: string, id: string): Promise<boolean> {
    assertScope(userId, id);
    const { count } = await this.prisma.offerMonitor.deleteMany({ where: { id, userId } });
    return count > 0;
  }

  // Conta desativada (BR-USER-004): as leituras que disparam trabalho sozinhas filtram `user.isActive`.
  async listActive(limit: number): Promise<Monitor[]> {
    const rows = await this.prisma.offerMonitor.findMany({
      where: { status: 'ACTIVE', user: { isActive: true } },
      select: MONITOR_SELECT,
      orderBy: { lastTickAt: { sort: 'asc', nulls: 'first' } },
      take: limit,
    });
    return rows.map(toMonitor);
  }

  async claimTick(id: string, expectedLastTickAt: Date | null, now: Date): Promise<boolean> {
    const { count } = await this.prisma.offerMonitor.updateMany({
      where: { id, status: 'ACTIVE', lastTickAt: expectedLastTickAt },
      data: { lastTickAt: now },
    });
    return count === 1;
  }

  async recordOutcome(id: string, result: BreakerResult): Promise<void> {
    await this.prisma.offerMonitor.updateMany({
      where: { id },
      data: {
        consecutiveFailures: result.consecutiveFailures,
        ...(result.trip ? { status: 'PAUSED_BY_GUARD' as const } : {}),
      },
    });
  }

  async findByGroupSource(userId: string, groupId: string): Promise<Monitor[]> {
    if (!userId || !groupId) {
      return [];
    }
    // `startsWith` pega as duas grafias do id (`…@g.us` e o antigo `…-group`); `isSameGroup` confirma.
    const rows = await this.prisma.offerMonitor.findMany({
      where: {
        userId,
        status: 'ACTIVE',
        user: { isActive: true },
        sources: {
          some: {
            kind: 'WHATSAPP_GROUP',
            groupId: { startsWith: groupCore(groupId) },
            status: 'ACTIVE',
          },
        },
      },
      select: MONITOR_SELECT,
    });
    return rows
      .map(toMonitor)
      .filter((m) =>
        m.sources.some(
          (s) =>
            s.kind === 'WHATSAPP_GROUP' &&
            s.status === 'ACTIVE' &&
            s.groupId !== null &&
            isSameGroup(s.groupId, groupId),
        ),
      );
  }

  async listActiveGroupIds(userId: string): Promise<string[]> {
    const rows = await this.prisma.offerMonitorSource.findMany({
      where: {
        kind: 'WHATSAPP_GROUP',
        status: 'ACTIVE',
        groupId: { not: null },
        monitor: { userId, status: 'ACTIVE', user: { isActive: true } },
      },
      select: { groupId: true },
      take: MAX_LIST_ITEMS,
    });
    return rows.flatMap((row) => (row.groupId === null ? [] : [row.groupId]));
  }

  async listUsersWithActiveGroups(limit: number): Promise<string[]> {
    const rows = await this.prisma.offerMonitor.findMany({
      where: {
        status: 'ACTIVE',
        user: { isActive: true },
        sources: { some: { kind: 'WHATSAPP_GROUP', status: 'ACTIVE' } },
      },
      distinct: ['userId'],
      select: { userId: true },
      take: limit,
    });
    return rows.map((row) => row.userId);
  }

  async listDueScanSources(before: Date, limit: number) {
    const rows = await this.prisma.offerMonitorSource.findMany({
      where: {
        kind: 'PAGE_SCAN',
        status: 'ACTIVE',
        url: { not: null },
        monitor: { status: 'ACTIVE', user: { isActive: true } },
        OR: [{ lastRunAt: null }, { lastRunAt: { lt: before } }],
      },
      select: { id: true, url: true, monitor: { select: MONITOR_SELECT } },
      orderBy: { lastRunAt: { sort: 'asc', nulls: 'first' } },
      take: limit,
    });
    return rows.flatMap((row) =>
      row.url === null ? [] : [{ monitor: toMonitor(row.monitor), sourceId: row.id, url: row.url }],
    );
  }

  /** Só o agendador chama, com ids que ele mesmo leu de `listDueScanSources`: não há id vindo do cliente. */
  async updateSource(
    sourceId: string,
    patch: { status?: SourceStatus; lastError?: string | null; lastRunAt?: Date },
  ): Promise<void> {
    await this.prisma.offerMonitorSource.updateMany({ where: { id: sourceId }, data: patch });
  }
}
