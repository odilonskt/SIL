import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ChatPendingActionStatus } from '../../../generated/prisma/client';
import { MAX_SCHEDULE_AHEAD_MS } from '../automation/schedule-window';
import { PrismaService } from '../shared/prisma/prisma.service';

const DAY_MS = 86_400_000;
const PENDING_SUBSCRIBER_DAYS = 7;
// A cota lê só o mês UTC corrente; 62 dias cobrem o mês atual e o anterior inteiros.
const CHAT_USAGE_MIN_DAYS = 62;
// Lotes curtos: uma purga grande não segura uma transação longa; o teto de lotes limita um run.
const CHAT_PURGE_BATCH = 500;
const CHAT_PURGE_MAX_BATCHES = 200;
const CHAT_ACTION_TERMINAL_STATUSES: ChatPendingActionStatus[] = [
  'CANCELED',
  'EXPIRED',
  'UNDONE',
  'FAILED',
];
// Ainda não terminais, mas vencidas (expiresAt) há mais que a retenção: nunca foram relidas para expirar.
const CHAT_ACTION_EXPIRABLE_STATUSES: ChatPendingActionStatus[] = ['PENDING', 'CONFIRMING'];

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
    const chatActions = await this.purgeChatActions(now);
    const chatUsage = await this.purgeChatUsage(now);
    const priceDays = this.config.get<number>('PRICE_HISTORY_RETENTION_DAYS') ?? 365;
    await this.prisma.productPriceSnapshot.deleteMany({
      where: { lastSeenAt: { lt: new Date(now - priceDays * DAY_MS) } },
    });

    return {
      views: views.count,
      clicks: clicks.count,
      pendingSubscribers: pending.count,
      expiredSessions: sessions.count,
      chatConversations,
      chatActions,
      chatUsage,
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

  // BR-CHAT-012/018: linhas terminais mais velhas que CHAT_RETENTION_DAYS, e também PENDING/CONFIRMING cujo
  // `expiresAt` já passou do corte (a expiração é preguiçosa: sem isso, ação nunca relida ficaria para sempre).
  // Em lotes por id, idempotente. Devolve só a contagem. Ação ainda válida nunca é apagada.
  private async purgeChatActions(now: number): Promise<number> {
    const days = this.config.get<number>('CHAT_RETENTION_DAYS') ?? 90;
    const cutoff = new Date(now - days * DAY_MS);
    // CONFIRMED ainda se desfaz até 60 s antes do envio, que pode estar a até 30 dias: guarda além da retenção
    // pelo horizonte máximo de agendamento (+1 dia de folga para a validade da proposta), para o undo não dar 404.
    const confirmedCutoff = new Date(cutoff.getTime() - MAX_SCHEDULE_AHEAD_MS - DAY_MS);
    const where = {
      OR: [
        { status: { in: CHAT_ACTION_TERMINAL_STATUSES }, createdAt: { lt: cutoff } },
        { status: 'CONFIRMED' as const, createdAt: { lt: confirmedCutoff } },
        { status: { in: CHAT_ACTION_EXPIRABLE_STATUSES }, expiresAt: { lt: cutoff } },
      ],
    };
    let total = 0;
    for (let i = 0; i < CHAT_PURGE_MAX_BATCHES; i++) {
      const batch = await this.prisma.chatPendingAction.findMany({
        where,
        select: { id: true },
        orderBy: { createdAt: 'asc' },
        take: CHAT_PURGE_BATCH,
      });
      if (batch.length === 0) break;
      const { count } = await this.prisma.chatPendingAction.deleteMany({
        where: { ...where, id: { in: batch.map((a) => a.id) } },
      });
      total += count;
      if (batch.length < CHAT_PURGE_BATCH) break;
    }
    return total;
  }

  // BR-CHAT-012: contadores de uso mensal (só userId + createdAt) também são metadado de atividade do chat.
  // Apaga o que passou de max(CHAT_RETENTION_DAYS, 62 dias): a cota nunca lê além do mês corrente. Idempotente.
  private async purgeChatUsage(now: number): Promise<number> {
    const days = Math.max(
      this.config.get<number>('CHAT_RETENTION_DAYS') ?? 90,
      CHAT_USAGE_MIN_DAYS,
    );
    const where = { createdAt: { lt: new Date(now - days * DAY_MS) } };
    const [chat, canvas] = await Promise.all([
      this.prisma.chatUsage.deleteMany({ where }),
      this.prisma.canvasAiSuggestionUsage.deleteMany({ where }),
    ]);
    return chat.count + canvas.count;
  }
}
