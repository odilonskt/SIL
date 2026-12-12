import { Injectable } from '@nestjs/common';
import { ChatRole, Prisma } from '../../../generated/prisma/client';
import { PrismaService } from '../shared/prisma/prisma.service';

export interface ConversationRow {
  id: string;
  title: string | null;
  createdAt: Date;
  lastMessageAt: Date;
}

export interface MessageRow {
  id: string;
  role: ChatRole;
  text: string;
  sources: Prisma.JsonValue | null;
  createdAt: Date;
}

export interface TimeCursor {
  at: Date;
  id: string;
}

export interface AssistantMessageData {
  text: string;
  sources: Prisma.InputJsonValue;
  inputTokens: number;
  outputTokens: number;
  estimatedCostCents: number;
}

/** Todo acesso filtra por `userId`: conversa de outro usuário é indistinguível de inexistente. */
@Injectable()
export class ChatConversationRepository {
  constructor(private readonly prisma: PrismaService) {}

  findOwned(userId: string, id: string): Promise<{ id: string } | null> {
    return this.prisma.chatConversation.findFirst({ where: { id, userId }, select: { id: true } });
  }

  /** Últimas `limit` mensagens em ordem cronológica. */
  async lastMessages(
    userId: string,
    conversationId: string,
    limit: number,
  ): Promise<Array<Pick<MessageRow, 'role' | 'text'>>> {
    const rows = await this.prisma.chatMessage.findMany({
      where: { conversationId, userId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit,
      select: { role: true, text: true },
    });
    return rows.reverse();
  }

  /** Cria a conversa já com a primeira mensagem do usuário. */
  async createWithUserMessage(userId: string, title: string, text: string): Promise<string> {
    const now = new Date();
    const created = await this.prisma.chatConversation.create({
      data: {
        userId,
        title,
        lastMessageAt: now,
        messages: { create: { userId, role: ChatRole.USER, text, createdAt: now } },
      },
      select: { id: true },
    });
    return created.id;
  }

  async addUserMessage(userId: string, conversationId: string, text: string): Promise<void> {
    const now = new Date();
    await this.prisma.$transaction([
      this.prisma.chatMessage.create({
        data: { conversationId, userId, role: ChatRole.USER, text, createdAt: now },
      }),
      this.prisma.chatConversation.updateMany({
        where: { id: conversationId, userId },
        data: { lastMessageAt: now },
      }),
    ]);
  }

  async addAssistantMessage(
    userId: string,
    conversationId: string,
    data: AssistantMessageData,
  ): Promise<void> {
    const now = new Date();
    await this.prisma.$transaction([
      this.prisma.chatMessage.create({
        data: { conversationId, userId, role: ChatRole.ASSISTANT, createdAt: now, ...data },
      }),
      this.prisma.chatConversation.updateMany({
        where: { id: conversationId, userId },
        data: { lastMessageAt: now },
      }),
    ]);
  }

  /** `limit + 1` linhas: a sobra indica próxima página. Ordem `lastMessageAt` desc, `id` desc. */
  listConversations(
    userId: string,
    limit: number,
    cursor?: TimeCursor,
  ): Promise<ConversationRow[]> {
    return this.prisma.chatConversation.findMany({
      where: {
        userId,
        ...(cursor
          ? {
              OR: [
                { lastMessageAt: { lt: cursor.at } },
                { lastMessageAt: cursor.at, id: { lt: cursor.id } },
              ],
            }
          : {}),
      },
      orderBy: [{ lastMessageAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      select: { id: true, title: true, createdAt: true, lastMessageAt: true },
    });
  }

  /** `limit + 1` linhas em ordem cronológica (`createdAt` asc, `id` asc). */
  listMessages(
    userId: string,
    conversationId: string,
    limit: number,
    cursor?: TimeCursor,
  ): Promise<MessageRow[]> {
    return this.prisma.chatMessage.findMany({
      where: {
        conversationId,
        userId,
        ...(cursor
          ? {
              OR: [
                { createdAt: { gt: cursor.at } },
                { createdAt: cursor.at, id: { gt: cursor.id } },
              ],
            }
          : {}),
      },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      take: limit + 1,
      select: { id: true, role: true, text: true, sources: true, createdAt: true },
    });
  }

  /** `true` se apagou (mensagens vão em cascata). */
  async deleteOwned(userId: string, id: string): Promise<boolean> {
    const { count } = await this.prisma.chatConversation.deleteMany({ where: { id, userId } });
    return count > 0;
  }
}
