import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { hashRecipient } from '../shared/mail/pii/hash-recipient';
import { ChatAgent, type ChatTurn } from './agent/chat-agent';
import type { ChatRunSummary } from './agent/chat-ports';
import { resolveChatRunLimits } from './agent/chat-run-limits';
import { sanitizeChatText } from './agent/chat-text';
import { CHAT_SYSTEM_PROMPT_VERSION } from './agent/chat-system-prompt';
import { chatConversationNotFound, chatInvalidCursor } from './chat-errors';
import {
  ChatConversationRepository,
  type ConversationRow,
  type MessageRow,
  type TimeCursor,
} from './chat-conversation.repository';
import { normalizeHistory } from './chat-history';
import { ChatRunLockService, type ChatRunLock } from './chat-run-lock.service';
import {
  CHAT_LIST_MAX_PAGE_SIZE,
  CHAT_TITLE_MAX_LENGTH,
  chatSourceSchema,
  type ChatSource,
  type ChatStreamEvent,
} from './contract';
import { ChatbotQuotaGuard } from './quota/chatbot-quota.guard';
import type { ChatQuotaTicket } from './quota/chat-user-quota.service';
import type { SendChatMessageDto } from './dto/send-chat-message.dto';

export interface ChatRunHandle {
  conversationId: string;
  /** Eventos validados; `end` sempre por último, exceto no cancelamento (ninguém lê). */
  events: AsyncGenerator<ChatStreamEvent>;
  /** Idempotente: libera a trava e estorna a cota se o modelo nunca foi chamado. */
  dispose(): Promise<void>;
}

export interface ConversationView {
  id: string;
  title: string | null;
  createdAt: string;
  lastMessageAt: string;
}

export interface ChatMessageView {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  sources: ChatSource[];
  createdAt: string;
}

export interface Page<T> {
  items: T[];
  /** Ausente na última página. */
  nextCursor?: string;
}

const encodeCursor = (at: Date, id: string): string =>
  Buffer.from(`${at.toISOString()}|${id}`, 'utf8').toString('base64url');

function decodeCursor(raw: string | undefined): TimeCursor | undefined {
  if (!raw) return undefined;
  const [iso, id, extra] = Buffer.from(raw, 'base64url').toString('utf8').split('|');
  const at = new Date(iso ?? '');
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (extra !== undefined || Number.isNaN(at.getTime()) || !id || !uuid.test(id)) {
    throw chatInvalidCursor();
  }
  return { at, id };
}

/** Título: primeira mensagem, sem controle nem quebra de linha, até 80 caracteres (sem cortar um par substituto). */
export function buildConversationTitle(text: string): string {
  const clean = sanitizeChatText(text).replace(/\s+/g, ' ');
  return Array.from(clean).slice(0, CHAT_TITLE_MAX_LENGTH).join('').trim();
}

@Injectable()
export class ChatbotService {
  private readonly logger = new Logger(ChatbotService.name);
  private readonly maxHistory: number;

  constructor(
    private readonly agent: ChatAgent,
    private readonly repo: ChatConversationRepository,
    private readonly guard: ChatbotQuotaGuard,
    private readonly locks: ChatRunLockService,
    config: ConfigService,
  ) {
    this.maxHistory = resolveChatRunLimits(config).maxHistoryMessages;
  }

  /**
   * Tudo que pode virar HTTP antes do stream: conta/assinatura/orçamento (403/429), conversa do dono (404), trava
   * (409), cota técnica (429), mensagem do usuário salva. Depois devolve o gerador de eventos.
   */
  async startRun(
    userId: string,
    dto: SendChatMessageDto,
    signal: AbortSignal,
  ): Promise<ChatRunHandle> {
    await this.guard.assertCanChat(userId);

    if (dto.conversationId && !(await this.repo.findOwned(userId, dto.conversationId))) {
      throw chatConversationNotFound();
    }
    const existingId = dto.conversationId;
    // Conversa nova n�o tem outra execu��o poss�vel: a trava dela � pega logo depois de criar.
    let lock: ChatRunLock | undefined = existingId
      ? await this.locks.acquire(userId, existingId)
      : undefined;
    let ticket: ChatQuotaTicket | undefined;
    try {
      ticket = await this.guard.charge(userId);
      let conversationId: string;
      let history: ChatTurn[] = [];
      if (existingId) {
        history = await this.loadHistory(userId, existingId);
        await this.repo.addUserMessage(userId, existingId, dto.text);
        conversationId = existingId;
      } else {
        conversationId = await this.repo.createWithUserMessage(
          userId,
          buildConversationTitle(dto.text),
          dto.text,
        );
        lock = await this.locks.acquire(userId, conversationId);
      }
      if (!lock) throw new Error('trava ausente');
      return this.buildHandle(userId, conversationId, dto.text, history, signal, lock, ticket);
    } catch (error) {
      // Falhou antes de chamar o modelo: devolve a trava e a cota.
      try {
        await ticket?.refund();
      } finally {
        await lock?.release();
      }
      throw error;
    }
  }

  private async loadHistory(userId: string, conversationId: string): Promise<ChatTurn[]> {
    const rows = await this.repo.lastMessages(userId, conversationId, this.maxHistory);
    return normalizeHistory(
      rows.map((m) => ({ role: m.role === 'USER' ? 'user' : 'assistant', text: m.text })),
    );
  }

  private buildHandle(
    userId: string,
    conversationId: string,
    message: string,
    history: ChatTurn[],
    signal: AbortSignal,
    lock: ChatRunLock,
    ticket: ChatQuotaTicket,
  ): ChatRunHandle {
    let summary: ChatRunSummary | undefined;
    let disposed = false;
    let started = false;
    const dispose = async (): Promise<void> => {
      if (disposed) return;
      disposed = true;
      // Estorno só se o modelo comprovadamente nunca foi chamado (BR-CHAT-011): a execução nem começou, ou terminou
      // sem despachar nenhuma chamada (`attempts` conta ao despachar, inclusive cancelada ou com falha do provedor).
      // Execução iniciada e interrompida sem resumo pode ter chamado o modelo: não estorna.
      const neverCalled = started
        ? summary !== undefined && summary.outcome !== 'completed' && summary.attempts === 0
        : true;
      try {
        if (neverCalled) {
          await ticket.refund();
        }
      } finally {
        // A trava sai mesmo se o estorno falhar; senão a conversa ficaria bloqueada até a renovação expirar.
        await lock.release();
      }
    };

    let text = '';
    // Mesmo conjunto que o cliente recebeu no evento `sources` (BR-CHAT-015); nunca do texto do modelo.
    let sources: ChatSource[] = [];
    const agent = this.agent;
    const persist = async (): Promise<void> => {
      if (summary?.outcome !== 'completed' || text.length === 0) return;
      try {
        await this.repo.addAssistantMessage(userId, conversationId, {
          text,
          sources,
          inputTokens: summary.inputTokens,
          outputTokens: summary.outputTokens,
          estimatedCostCents: summary.estimatedCostCents,
        });
      } catch (error) {
        this.logger.warn(
          `chat_persist_failed promptVersion=${CHAT_SYSTEM_PROMPT_VERSION} user=${hashRecipient(userId)} conversationId=${conversationId} reason=${error instanceof Error ? error.name : typeof error}`,
        );
      }
    };

    async function* events(): AsyncGenerator<ChatStreamEvent> {
      started = true;
      try {
        for await (const event of agent.run({
          userId,
          conversationId,
          message,
          history,
          signal,
          onFinish: (s) => {
            summary = s;
          },
        })) {
          if (event.type === 'text') text += event.delta;
          if (event.type === 'sources') sources = event.sources;
          // A linha do assistente existe antes de o cliente ver `end`.
          if (event.type === 'end') await persist();
          yield event;
        }
      } finally {
        await dispose();
      }
    }

    return { conversationId, events: events(), dispose };
  }

  async listConversations(
    userId: string,
    limit: number,
    rawCursor?: string,
  ): Promise<Page<ConversationView>> {
    const cursor = decodeCursor(rawCursor);
    const rows = await this.repo.listConversations(userId, this.clampLimit(limit), cursor);
    return this.page(rows, limit, (r: ConversationRow) => ({
      view: {
        id: r.id,
        title: r.title,
        createdAt: r.createdAt.toISOString(),
        lastMessageAt: r.lastMessageAt.toISOString(),
      },
      cursor: encodeCursor(r.lastMessageAt, r.id),
    }));
  }

  async listMessages(
    userId: string,
    conversationId: string,
    limit: number,
    rawCursor?: string,
  ): Promise<Page<ChatMessageView>> {
    if (!(await this.repo.findOwned(userId, conversationId))) throw chatConversationNotFound();
    const cursor = decodeCursor(rawCursor);
    const rows = await this.repo.listMessages(
      userId,
      conversationId,
      this.clampLimit(limit),
      cursor,
    );
    return this.page(rows, limit, (r: MessageRow) => ({
      view: {
        id: r.id,
        role: r.role === 'USER' ? 'user' : 'assistant',
        text: r.text,
        sources: parseSources(r.sources),
        createdAt: r.createdAt.toISOString(),
      },
      cursor: encodeCursor(r.createdAt, r.id),
    }));
  }

  async deleteConversation(userId: string, conversationId: string): Promise<void> {
    if (!(await this.repo.deleteOwned(userId, conversationId))) throw chatConversationNotFound();
  }

  private clampLimit(limit: number): number {
    return Math.min(Math.max(Math.trunc(limit), 1), CHAT_LIST_MAX_PAGE_SIZE);
  }

  private page<R, V>(
    rows: R[],
    limit: number,
    map: (row: R) => { view: V; cursor: string },
  ): Page<V> {
    const size = this.clampLimit(limit);
    const pageRows = rows.slice(0, size).map(map);
    const hasMore = rows.length > size;
    return {
      items: pageRows.map((r) => r.view),
      ...(hasMore ? { nextCursor: pageRows[pageRows.length - 1].cursor } : {}),
    };
  }
}

function parseSources(raw: unknown): ChatSource[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((item) => {
    const parsed = chatSourceSchema.safeParse(item);
    return parsed.success ? [parsed.data] : [];
  });
}
