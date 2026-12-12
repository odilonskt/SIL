import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../shared/prisma/prisma.service';

const DAY_MS = 86_400_000;
const PENDING_SUBSCRIBER_DAYS = 7;
// Lotes curtos: uma purga grande não segura uma transação longa; o teto de lotes limita um run.
const CHAT_PURGE_BATCH = 500;
const CHAT_PURGE_MAX_BATCHES = 200;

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

    const chatConversations = await this.purgeChats(now);

    return {
      views: views.count,
      clicks: clicks.count,
      pendingSubscribers: pending.count,
      expiredSessions: sessions.count,
      chatConversations,
    };
  }

  // BR-CHAT-012: apaga conversas sem mensagem nova há CHAT_RETENTION_DAYS; ChatMessage sai em cascata (FK).
  // Em lotes por id; idempotente (o filtro só pega o que sobrou). Devolve só a contagem, nunca conteúdo.
  private async purgeChats(now: number): Promise<number> {
    const days = this.config.get<number>('CHAT_RETENTION_DAYS') ?? 90;
    const cutoff = new Date(now - days * DAY_MS);
    let total = 0;
    for (let i = 0; i < CHAT_PURGE_MAX_BATCHES; i++) {
      const batch = await this.prisma.chatConversation.findMany({
        where: { lastMessageAt: { lt: cutoff } },
        select: { id: true },
        orderBy: { lastMessageAt: 'asc' },
        take: CHAT_PURGE_BATCH,
      });
      if (batch.length === 0) break;
      const { count } = await this.prisma.chatConversation.deleteMany({
        where: { id: { in: batch.map((c) => c.id) }, lastMessageAt: { lt: cutoff } },
      });
      total += count;
      if (batch.length < CHAT_PURGE_BATCH) break;
    }
    return total;
  }
}
