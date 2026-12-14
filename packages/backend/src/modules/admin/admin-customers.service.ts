import { BadRequestException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PlanTier, Prisma } from '../../../generated/prisma/client';
import { PrismaService } from '../shared/prisma/prisma.service';
import {
  CUSTOMERS_MAX_LIMIT,
  CustomersListQueryDto,
  MetricsPeriod,
} from './dto/customers-query.dto';

const DAY_MS = 24 * 60 * 60 * 1000;
const DEFAULT_PERIOD: MetricsPeriod = 30;
const DEFAULT_CACHE_TTL_SECONDS = 60;
const AUDIT_ENTITY = 'CustomerMetrics';

export interface RequestMeta {
  ip?: string;
  userAgent?: string;
}

// `%`, `_` e `\` são curingas do LIKE: sem escape, a busca "%" listaria todos os clientes.
export const escapeLike = (s: string): string => s.replace(/[\\%_]/g, '\\$&');

export interface UnavailableMetric {
  available: false;
  value: null;
}

export interface CustomerMetrics {
  period: MetricsPeriod;
  total: number;
  newSignups: number;
  active: number;
  inactive: number;
  byPlan: { tier: PlanTier | 'NONE'; count: number }[];
  canceled: UnavailableMetric;
  trialConversion: UnavailableMetric;
}

export interface CustomerListItem {
  id: string;
  name: string;
  email: string;
  isActive: boolean;
  createdAt: Date;
  plan: PlanTier | null;
}

export interface CustomerList {
  items: CustomerListItem[];
  total: number;
  page: number;
  limit: number;
}

const CUSTOMER_LIST_SELECT = {
  id: true,
  name: true,
  email: true,
  isActive: true,
  createdAt: true,
  subscription: { select: { status: true, expiresAt: true, plan: { select: { tier: true } } } },
} satisfies Prisma.UserSelect;

@Injectable()
export class AdminCustomersService {
  // shortcut: cache em memória por instância; migrar para Redis com várias réplicas. BR-ADM-002: só agregados.
  private readonly cache = new Map<MetricsPeriod, { expiresAt: number; value: CustomerMetrics }>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  async getMetrics(
    adminId: string,
    period: MetricsPeriod = DEFAULT_PERIOD,
    meta: RequestMeta = {},
  ): Promise<CustomerMetrics> {
    await this.audit(adminId, 'CUSTOMER_METRICS_VIEWED', `period=${period}`, meta);
    const hit = this.cache.get(period);
    if (hit && hit.expiresAt > Date.now()) return hit.value;
    // Snapshot único: contagens relacionadas não podem enxergar populações diferentes (total - withPlan >= 0).
    const value = await this.prisma.$transaction((tx) => this.computeMetrics(tx, period), {
      isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
    });
    const ttl =
      (this.config.get<number>('ADMIN_METRICS_CACHE_TTL_SECONDS') ?? DEFAULT_CACHE_TTL_SECONDS) *
      1000;
    this.cache.set(period, { expiresAt: Date.now() + ttl, value });
    return value;
  }

  async list(
    adminId: string,
    query: CustomersListQueryDto,
    meta: RequestMeta = {},
  ): Promise<CustomerList> {
    // Defesa em profundidade: o DTO já barra datas inválidas (400), mas nunca devolvemos 500 por Invalid Date.
    for (const d of [query.signupFrom, query.signupTo]) {
      if (d && Number.isNaN(new Date(d).getTime())) {
        throw new BadRequestException({
          code: 'INVALID_SIGNUP_DATE',
          message: 'Data de cadastro inválida.',
        });
      }
    }
    const page = query.page ?? 1;
    const limit = Math.min(query.limit ?? 20, CUSTOMERS_MAX_LIMIT);
    // Só o formato dos filtros vai para a auditoria: nunca o termo buscado.
    const filters = [
      `page=${page}`,
      `limit=${limit}`,
      query.search ? 'search=1' : null,
      query.plan ? `plan=${query.plan}` : null,
      query.status ? `status=${query.status}` : null,
      query.signupFrom || query.signupTo ? 'signup=1' : null,
    ].filter(Boolean);
    await this.audit(adminId, 'CUSTOMER_LIST_VIEWED', filters.join(';'), meta);

    const now = new Date();
    const where = this.listWhere(query, now);
    const [rows, total] = await Promise.all([
      this.prisma.user.findMany({
        where,
        select: CUSTOMER_LIST_SELECT,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.user.count({ where }),
    ]);
    const items = rows.map(({ subscription, ...u }) => ({
      ...u,
      plan: subscription && this.isValid(subscription, now) ? subscription.plan.tier : null,
    }));
    return { items, total, page, limit };
  }

  private async computeMetrics(
    db: Prisma.TransactionClient,
    period: MetricsPeriod,
  ): Promise<CustomerMetrics> {
    const customer: Prisma.UserWhereInput = { role: 'USER' };
    const now = new Date();
    const since = new Date(now.getTime() - period * DAY_MS);
    const [total, newSignups, inactive, subs] = await Promise.all([
      db.user.count({ where: customer }),
      db.user.count({ where: { ...customer, createdAt: { gte: since } } }),
      db.user.count({ where: { ...customer, isActive: false } }),
      db.subscription.groupBy({
        by: ['planId'],
        where: { user: customer, ...this.activeSubscription(now) },
        _count: { _all: true },
      }),
    ]);
    const plans = await db.plan.findMany({
      where: { id: { in: subs.map((s) => s.planId) } },
      select: { id: true, tier: true },
    });
    const tierOf = new Map(plans.map((p) => [p.id, p.tier]));
    const counts = new Map<PlanTier, number>();
    for (const s of subs) {
      const tier = tierOf.get(s.planId);
      if (tier) counts.set(tier, (counts.get(tier) ?? 0) + s._count._all);
    }
    const withPlan = [...counts.values()].reduce((a, b) => a + b, 0);
    return {
      period,
      total,
      newSignups,
      active: total - inactive,
      inactive,
      byPlan: [
        ...[...counts].map(([tier, count]) => ({ tier, count })),
        { tier: 'NONE' as const, count: total - withPlan },
      ],
      canceled: { available: false, value: null },
      trialConversion: { available: false, value: null },
    };
  }

  private activeSubscription(now: Date): Prisma.SubscriptionWhereInput {
    return { status: 'ACTIVE', OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] };
  }

  private isValid(sub: { status: string; expiresAt: Date | null }, now: Date): boolean {
    return sub.status === 'ACTIVE' && (!sub.expiresAt || sub.expiresAt > now);
  }

  private listWhere(q: CustomersListQueryDto, now: Date): Prisma.UserWhereInput {
    const and: Prisma.UserWhereInput[] = [{ role: 'USER' }];
    if (q.search) {
      const term = escapeLike(q.search);
      and.push({
        OR: [
          { name: { contains: term, mode: 'insensitive' } },
          { email: { contains: term, mode: 'insensitive' } },
        ],
      });
    }
    if (q.status) and.push({ isActive: q.status === 'active' });
    if (q.signupFrom || q.signupTo) {
      and.push({
        createdAt: {
          ...(q.signupFrom ? { gte: new Date(q.signupFrom) } : {}),
          ...(q.signupTo ? this.signupUpperBound(q.signupTo) : {}),
        },
      });
    }
    if (q.plan === 'NONE') {
      and.push({ NOT: { subscription: { is: this.activeSubscription(now) } } });
    } else if (q.plan) {
      and.push({
        subscription: { is: { ...this.activeSubscription(now), plan: { tier: q.plan } } },
      });
    }
    return { AND: and };
  }

  // Data sem hora (AAAA-MM-DD) inclui o dia inteiro: limite exclusivo no dia seguinte.
  private signupUpperBound(v: string): Prisma.DateTimeFilter {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return { lte: new Date(v) };
    return { lt: new Date(new Date(v).getTime() + DAY_MS) };
  }

  private audit(userId: string, action: string, entityId: string, meta: RequestMeta) {
    return this.prisma.auditLog.create({
      data: {
        action,
        entity: AUDIT_ENTITY,
        entityId,
        userId,
        ip: meta.ip,
        userAgent: meta.userAgent,
      },
    });
  }
}
