import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PlanTier, Prisma } from '../../../generated/prisma/client';
import { SIGNUP_TRIAL_PROVIDER } from '../shared/plan-access/plan-access.service';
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

/**
 * Análise de um cliente (BR-ADM-003): só contagens e estados, nunca conteúdo (mensagens, textos, links, IPs).
 * Uso no período = criado nos últimos N dias (7, 30 ou 90).
 */
export interface CustomerAnalysis {
  period: MetricsPeriod;
  customer: {
    id: string;
    name: string;
    email: string;
    isActive: boolean;
    emailVerified: boolean;
    twoFactorEnabled: boolean;
    createdAt: Date;
    lastLoginAt: Date | null;
  };
  plan: {
    tier: PlanTier | null;
    status: string | null;
    expiresAt: Date | null;
    /** Teste grátis do cadastro (BR-PAY-022). */
    trial: boolean;
    /** Assinatura ACTIVE e não vencida. */
    valid: boolean;
  };
  usage: {
    affiliateLinks: { total: number; inPeriod: number };
    clicksInPeriod: number;
    publicationsInPeriod: { sent: number; failed: number; scheduled: number };
    campaigns: { total: number; active: number };
    activeConnections: number;
    aiInPeriod: { text: number; chat: number; canvas: number };
    canvasDesigns: number;
    supportTickets: { open: number; total: number };
  };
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

  /**
   * Análise de um cliente para o ADMIN (BR-ADM-003). Só `role = USER` (staff dá 404, igual a id inexistente). Cada
   * consulta grava `AuditLog` com o id do cliente. Sem cache: é dado de uma pessoa.
   */
  async analyze(
    adminId: string,
    customerId: string,
    period: MetricsPeriod = DEFAULT_PERIOD,
    meta: RequestMeta = {},
  ): Promise<CustomerAnalysis> {
    const user = await this.prisma.user.findFirst({
      where: { id: customerId, role: 'USER' },
      select: {
        id: true,
        name: true,
        email: true,
        isActive: true,
        emailVerifiedAt: true,
        twoFactorEnabled: true,
        createdAt: true,
        subscription: {
          select: {
            status: true,
            expiresAt: true,
            provider: true,
            plan: { select: { tier: true } },
          },
        },
      },
    });
    if (!user) {
      throw new NotFoundException({
        code: 'CUSTOMER_NOT_FOUND',
        message: 'Cliente não encontrado.',
      });
    }
    await this.audit(
      adminId,
      'CUSTOMER_ANALYSIS_VIEWED',
      `customer=${user.id};period=${period}`,
      meta,
    );

    const now = new Date();
    const since = new Date(now.getTime() - period * DAY_MS);
    const userId = user.id;
    const inPeriod = { gte: since };
    const db = this.prisma;
    const [
      lastLogin,
      linksTotal,
      linksInPeriod,
      clicksInPeriod,
      sent,
      failed,
      scheduled,
      campaignsTotal,
      campaignsActive,
      activeConnections,
      aiText,
      aiChat,
      aiCanvas,
      canvasDesigns,
      ticketsOpen,
      ticketsTotal,
    ] = await Promise.all([
      db.auditLog.findFirst({
        where: { userId, entity: 'User', action: { in: ['LOGIN', 'NEW_DEVICE_LOGIN'] } },
        orderBy: { createdAt: 'desc' },
        select: { createdAt: true },
      }),
      db.affiliateLink.count({ where: { userId } }),
      db.affiliateLink.count({ where: { userId, createdAt: inPeriod } }),
      db.affiliateLinkClick.count({ where: { affiliateLink: { userId }, createdAt: inPeriod } }),
      db.salesPost.count({ where: { userId, status: 'SENT', createdAt: inPeriod } }),
      db.salesPost.count({ where: { userId, status: 'FAILED', createdAt: inPeriod } }),
      db.salesPost.count({ where: { userId, status: 'SCHEDULED' } }),
      db.campaign.count({ where: { userId } }),
      db.campaign.count({ where: { userId, status: 'ACTIVE' } }),
      db.socialConnection.count({ where: { userId, isActive: true } }),
      db.aiGeneration.count({ where: { userId, createdAt: inPeriod } }),
      db.chatUsage.count({ where: { userId, createdAt: inPeriod } }),
      db.canvasAiSuggestionUsage.count({ where: { userId, createdAt: inPeriod } }),
      db.canvasDesign.count({ where: { userId, isTemplate: false } }),
      db.supportTicket.count({ where: { userId, status: { in: ['OPEN', 'IN_PROGRESS'] } } }),
      db.supportTicket.count({ where: { userId } }),
    ]);

    const sub = user.subscription;
    const valid = !!sub && this.isValid(sub, now);
    return {
      period,
      customer: {
        id: user.id,
        name: user.name,
        email: user.email,
        isActive: user.isActive,
        emailVerified: !!user.emailVerifiedAt,
        twoFactorEnabled: user.twoFactorEnabled,
        createdAt: user.createdAt,
        lastLoginAt: lastLogin?.createdAt ?? null,
      },
      plan: {
        tier: sub?.plan.tier ?? null,
        status: sub?.status ?? null,
        expiresAt: sub?.expiresAt ?? null,
        trial: sub?.provider === SIGNUP_TRIAL_PROVIDER && sub.plan.tier !== 'FREE',
        valid,
      },
      usage: {
        affiliateLinks: { total: linksTotal, inPeriod: linksInPeriod },
        clicksInPeriod,
        publicationsInPeriod: { sent, failed, scheduled },
        campaigns: { total: campaignsTotal, active: campaignsActive },
        activeConnections,
        aiInPeriod: { text: aiText, chat: aiChat, canvas: aiCanvas },
        canvasDesigns,
        supportTickets: { open: ticketsOpen, total: ticketsTotal },
      },
    };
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
