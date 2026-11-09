import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../shared/prisma/prisma.service';

const DAY_MS = 86_400_000;
const PENDING_SUBSCRIBER_DAYS = 7;

@Injectable()
export class DataRetentionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  // Anonimiza (não apaga): analytics usa count/groupBy e não lê ip/userAgent.
  // O filtro exclui o que já foi anulado, então rodar de novo altera 0 linhas.
  async run() {
    const now = Date.now();
    const days = this.config.get<number>('ANALYTICS_LOG_RETENTION_DAYS') ?? 90;
    const cutoff = new Date(now - days * DAY_MS);
    const where = {
      createdAt: { lt: cutoff },
      OR: [{ ip: { not: null } }, { userAgent: { not: null } }],
    };
    const data = { ip: null, userAgent: null };

    const [views, clicks, pending, sessions] = await Promise.all([
      this.prisma.productViewLog.updateMany({ where, data }),
      this.prisma.affiliateLinkClick.updateMany({ where, data }),
      this.prisma.statusSubscriber.deleteMany({
        where: {
          confirmedAt: null,
          createdAt: { lt: new Date(now - PENDING_SUBSCRIBER_DAYS * DAY_MS) },
        },
      }),
      // Session nunca expira sozinha no banco: sem isso a tabela só cresce (uma linha por login).
      this.prisma.session.deleteMany({ where: { expiresAt: { lt: new Date(now) } } }),
    ]);

    return {
      views: views.count,
      clicks: clicks.count,
      pendingSubscribers: pending.count,
      expiredSessions: sessions.count,
    };
  }
}
