import { Injectable } from '@nestjs/common';
import { PrismaService } from '../shared/prisma/prisma.service';

const DEFAULT_PAGE_SIZE = 10;
const MAX_PAGE_SIZE = 50;

// Ações "de conquista" que fazem sentido num feed pessoal — login, troca de
// senha e afins ficam de fora de propósito (isso é log de segurança, não
// atividade que a pessoa quer ver numa timeline).
const FEED_ACTIONS = [
  'AFFILIATE_LINK_GENERATED',
  'AUTOMATION_STARTED',
  'AUTOMATION_FAILED',
  'API_KEY_CREATED',
  'API_KEY_REVOKED',
  'PAYMENT_CONFIRMED',
  'TELEGRAM_LINKED',
  'TELEGRAM_UNLINKED',
  'SUPPORT_TICKET_CREATED',
  'SUPPORT_TICKET_UPDATED',
] as const;

const ACTIVITY_SELECT = {
  id: true,
  action: true,
  entity: true,
  entityId: true,
  createdAt: true,
} as const;

@Injectable()
export class ActivityService {
  constructor(private readonly prisma: PrismaService) {}

  async getRecentActivity(userId: string, page = 1, limit = DEFAULT_PAGE_SIZE) {
    const safePage = Number.isInteger(page) ? Math.max(1, page) : 1;
    const safeLimit = Number.isInteger(limit)
      ? Math.min(Math.max(1, limit), MAX_PAGE_SIZE)
      : DEFAULT_PAGE_SIZE;
    const where = { userId, action: { in: [...FEED_ACTIONS] } };

    const [items, total] = await Promise.all([
      this.prisma.auditLog.findMany({
        where,
        select: ACTIVITY_SELECT,
        orderBy: { createdAt: 'desc' },
        skip: (safePage - 1) * safeLimit,
        take: safeLimit,
      }),
      this.prisma.auditLog.count({ where }),
    ]);

    return {
      items,
      meta: {
        total,
        page: safePage,
        limit: safeLimit,
        totalPages: Math.ceil(total / safeLimit),
      },
    };
  }
}
