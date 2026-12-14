import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { SalesPostsService } from '../../automation/sales-posts.service';
import { MIN_SCHEDULE_LEAD_MS } from '../../automation/schedule-window';
import { PrismaService } from '../../shared/prisma/prisma.service';
import {
  StrictCounterService,
  StrictCounterUnavailableError,
} from '../../shared/redis/strict-counter.service';
import { ZapiPolicyProvider } from '../../zapi/infrastructure/zapi-policy.provider';
import {
  chatActionDailyLimit,
  chatActionExpired,
  chatActionInProgress,
  chatActionNotFound,
  chatActionNotPending,
  chatActionNotUndoable,
  chatActionQuietHours,
  chatActionStale,
  chatUnavailable,
  CHAT_ACTION_ERROR_CODES,
} from '../chat-errors';
import {
  CHAT_ACTION_CONFIRMING_STALE_MS,
  CHAT_ACTION_MAX_CONFIRMS_PER_DAY,
  CHAT_ACTION_UNDO_LEAD_MS,
  CHAT_TOOLS,
  chatToolNameSchema,
  type ChatActionView,
  type ChatActionStatus,
} from '../contract';
import {
  ACTION_POST_SELECT,
  buildActionSummary,
  postContentFingerprint,
  undoableUntil,
  zapiWouldBeQuiet,
  type ActionPost,
} from './chat-action-post';

const DAY_TTL_SECONDS = 25 * 60 * 60;

/** Identidade do agendamento gravada no post (`idempotencyKey`): só a ação que o gravou o reconhece como seu. */
const scheduleRef = (actionId: string) => `chat-action:${actionId}`;
/** Marcador da cobrança da cota: uma cobrança por ação, qualquer que seja o número de tentativas. */
const chargeMarker = (actionId: string) => `chat:action:confirm:charged:${actionId}`;

interface ActionRow {
  id: string;
  userId: string;
  tool: string;
  params: unknown;
  status: ChatActionStatus;
  expiresAt: Date;
  confirmedAt: Date | null;
  undoneAt: Date | null;
  result: unknown;
  errorCode: string | null;
  updatedAt: Date;
}

interface ScheduleParams {
  postId: string;
  scheduledAt: Date;
}

/**
 * Consulta, confirma, cancela e desfaz ações pendentes do chat (BR-CHAT-016/017/018). Só o usuário dono age, por
 * endpoint HTTP: o modelo nunca confirma. O efeito real é `SalesPostsService.scheduleDraft` (idempotente por si).
 */
@Injectable()
export class ChatActionsService {
  private readonly logger = new Logger(ChatActionsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly salesPosts: SalesPostsService,
    private readonly counter: StrictCounterService,
    private readonly zapiPolicy: ZapiPolicyProvider,
  ) {}

  async get(userId: string, id: string): Promise<ChatActionView> {
    return this.toView(await this.expireIfNeeded(await this.load(userId, id)));
  }

  async confirm(userId: string, id: string): Promise<ChatActionView> {
    const row = await this.expireIfNeeded(await this.load(userId, id));
    switch (row.status) {
      case 'CONFIRMED':
        return this.toView(row);
      case 'EXPIRED':
        throw chatActionExpired();
      case 'FAILED':
        throw this.failureFor(row.errorCode);
      case 'CANCELED':
      case 'UNDONE':
        throw chatActionNotPending();
      case 'CONFIRMING': {
        const attempt = await this.takeOverStuck(row);
        if (!attempt) return this.loserResult(userId, id);
        return this.execute(row, attempt);
      }
      case 'PENDING': {
        const attempt = await this.claim(row);
        if (!attempt) return this.loserResult(userId, id);
        return this.execute(row, attempt);
      }
    }
  }

  async cancel(userId: string, id: string): Promise<ChatActionView> {
    const row = await this.expireIfNeeded(await this.load(userId, id));
    if (row.status === 'CANCELED') return this.toView(row);
    if (row.status === 'EXPIRED') throw chatActionExpired();
    if (row.status !== 'PENDING') throw chatActionNotPending();

    const { count } = await this.prisma.chatPendingAction.updateMany({
      where: { id, userId, status: 'PENDING' },
      data: { status: 'CANCELED' },
    });
    if (count === 1) await this.audit('CHAT_ACTION_CANCELED', userId, id);
    // Perdeu a corrida (confirmou ou cancelou em paralelo): devolve o estado real.
    const fresh = await this.load(userId, id);
    if (fresh.status !== 'CANCELED') throw chatActionNotPending();
    return this.toView(fresh);
  }

  async undo(userId: string, id: string): Promise<ChatActionView> {
    const row = await this.load(userId, id);
    if (row.status === 'UNDONE') return this.toView(row);
    if (row.status !== 'CONFIRMED') throw chatActionNotUndoable();

    const params = this.parseParams(row);
    if (!params) throw chatActionNotUndoable();
    if (params.scheduledAt.getTime() - Date.now() < CHAT_ACTION_UNDO_LEAD_MS) {
      throw chatActionNotUndoable();
    }

    const post = await this.prisma.salesPost.findFirst({
      where: { id: params.postId, userId },
      select: { status: true },
    });
    // Já CANCELED (repetição após falha ao gravar UNDONE): só fecha a ação, sem nova escrita no post.
    if (post?.status !== 'CANCELED') {
      try {
        await this.salesPosts.cancelScheduled(userId, params.postId);
      } catch (error) {
        throw this.mapUndoError(error);
      }
    }
    const { count } = await this.prisma.chatPendingAction.updateMany({
      where: { id, userId, status: 'CONFIRMED' },
      data: { status: 'UNDONE', undoneAt: new Date() },
    });
    if (count === 1) await this.audit('CHAT_ACTION_UNDONE', userId, id);
    return this.toView(await this.load(userId, id));
  }

  // --- confirmação ---

  /**
   * PENDING -> CONFIRMING: `count == 1` vence e recebe o token da tentativa (guardado em `result.attempt`). Toda
   * transição seguinte exige esse token: uma tentativa superada não solta nem conclui a claim da nova.
   */
  private async claim(row: ActionRow): Promise<string | null> {
    const attempt = randomUUID();
    const { count } = await this.prisma.chatPendingAction.updateMany({
      where: { id: row.id, userId: row.userId, status: 'PENDING', expiresAt: { gt: new Date() } },
      data: { status: 'CONFIRMING', result: this.withAttempt(row, attempt) },
    });
    return count === 1 ? attempt : null;
  }

  /** CONFIRMING preso (> 60 s sem mexer): quem renova o `updatedAt` primeiro retoma, com token novo. */
  private async takeOverStuck(row: ActionRow): Promise<string | null> {
    const attempt = randomUUID();
    const stale = new Date(Date.now() - CHAT_ACTION_CONFIRMING_STALE_MS);
    const { count } = await this.prisma.chatPendingAction.updateMany({
      where: { id: row.id, userId: row.userId, status: 'CONFIRMING', updatedAt: { lt: stale } },
      data: { status: 'CONFIRMING', result: this.withAttempt(row, attempt) },
    });
    return count === 1 ? attempt : null;
  }

  private withAttempt(row: ActionRow, attempt: string) {
    const base = row.result && typeof row.result === 'object' ? (row.result as object) : {};
    return { ...base, attempt };
  }

  /** CAS da tentativa: só vale se a linha ainda está em CONFIRMING e com o NOSSO token. */
  private mine(row: ActionRow, attempt: string) {
    return {
      id: row.id,
      userId: row.userId,
      status: 'CONFIRMING' as const,
      result: { path: ['attempt'], equals: attempt },
    };
  }

  /** Perdeu o CAS: devolve o resultado guardado se já terminou; senão há outra confirmação em andamento. */
  private async loserResult(userId: string, id: string): Promise<ChatActionView> {
    const fresh = await this.expireIfNeeded(await this.load(userId, id));
    switch (fresh.status) {
      case 'CONFIRMED':
        return this.toView(fresh);
      case 'EXPIRED':
        throw chatActionExpired();
      case 'FAILED':
        throw this.failureFor(fresh.errorCode);
      case 'CANCELED':
      case 'UNDONE':
        throw chatActionNotPending();
      case 'PENDING':
      case 'CONFIRMING':
        throw chatActionInProgress();
    }
  }

  /** Só roda com a linha em CONFIRMING e já nossa (`attempt` é o token da claim). */
  private async execute(row: ActionRow, attempt: string): Promise<ChatActionView> {
    const { userId, id } = row;
    // Reparseia com o schema do contrato: a coluna é Json e nunca é confiada.
    const params = this.parseParams(row);
    if (!params) return this.fail(row, attempt, CHAT_ACTION_ERROR_CODES.stale);

    const post = (await this.prisma.salesPost.findFirst({
      where: { id: params.postId, userId },
      select: ACTION_POST_SELECT,
    })) as ActionPost | null;

    // Retomada: SÓ vale se o agendamento foi gravado por esta ação (mesma identidade e horário). O post agendado por
    // outra ação não é sucesso desta. Não pede permissão nova (expiração, cota, silêncio): só garante o job e fecha.
    const recovered =
      post?.status === 'SCHEDULED' &&
      post.scheduledAt?.getTime() === params.scheduledAt.getTime() &&
      post.idempotencyKey === scheduleRef(id);

    if (!recovered) {
      // Começar um agendamento novo exige a ação ainda válida, também na retomada de um CONFIRMING preso.
      if (row.expiresAt.getTime() <= Date.now()) return this.expire(row, attempt);
      if (
        !post ||
        post.status !== 'DRAFT' ||
        params.scheduledAt.getTime() - Date.now() < MIN_SCHEDULE_LEAD_MS ||
        post.targets.length === 0
      ) {
        return this.fail(row, attempt, CHAT_ACTION_ERROR_CODES.stale);
      }
      // O post mudou desde a proposta (outra aba): o usuário não viu este conteúdo. Sem impressão guardada, nega.
      if (this.storedFingerprint(row) !== postContentFingerprint(post)) {
        return this.fail(row, attempt, CHAT_ACTION_ERROR_CODES.stale);
      }
      if (zapiWouldBeQuiet(post, params.scheduledAt, this.zapiPolicy.get())) {
        return this.fail(row, attempt, CHAT_ACTION_ERROR_CODES.quietHours);
      }
      await this.chargeDailyCap(row, attempt);
    }

    try {
      // Idempotente: no replay só garante o job de despacho (mesma identidade `scheduleRef`).
      await this.salesPosts.scheduleDraft(
        userId,
        params.postId,
        params.scheduledAt,
        scheduleRef(id),
      );
    } catch (error) {
      if (this.isStale(error)) return this.fail(row, attempt, CHAT_ACTION_ERROR_CODES.stale);
      // Plano, cadência, teto diário, conexão: nada foi agendado; volta a PENDING para tentar de novo até expirar.
      await this.release(row, attempt);
      throw error;
    }
    return this.finish(row, attempt, params, 'SCHEDULED');
  }

  /** Teto técnico de confirmações por dia (BR-CHAT-018). Redis fora nega (503) e devolve a ação a PENDING. */
  private async chargeDailyCap(row: ActionRow, attempt: string): Promise<void> {
    const key = `chat:action:confirm:day:${row.userId}:${new Date().toISOString().slice(0, 10)}`;
    let used: number | null;
    try {
      // Idempotente por ação: uma retomada não cobra de novo (null = esta ação já foi cobrada).
      used = await this.counter.chargeOnce(chargeMarker(row.id), {
        key,
        ttlSeconds: DAY_TTL_SECONDS,
      });
    } catch (error) {
      await this.release(row, attempt);
      if (error instanceof StrictCounterUnavailableError) throw chatUnavailable();
      throw error;
    }
    if (used !== null && used > CHAT_ACTION_MAX_CONFIRMS_PER_DAY) {
      await this.release(row, attempt);
      throw chatActionDailyLimit();
    }
  }

  /** Devolve a cota da ação (idempotente). Redis fora não mascara o erro original: só registra o nome. */
  private async refund(id: string): Promise<void> {
    try {
      await this.counter.refundOnce(chargeMarker(id));
    } catch (error) {
      this.logger.warn(`refund falhou: ${error instanceof Error ? error.name : 'erro'}`);
    }
  }

  private async finish(
    row: ActionRow,
    attempt: string,
    params: ScheduleParams,
    postStatus: string,
  ): Promise<ChatActionView> {
    const result = {
      postId: params.postId,
      status: postStatus,
      scheduledAt: params.scheduledAt.toISOString(),
    };
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.chatPendingAction.updateMany({
        where: this.mine(row, attempt),
        data: { status: 'CONFIRMED', confirmedAt: new Date(), result },
      });
      if (count === 1) {
        // Só ids: nunca texto do post nem do modelo.
        await tx.auditLog.create({
          data: {
            action: 'CHAT_ACTION_CONFIRMED',
            entity: 'ChatPendingAction',
            entityId: row.id,
            userId: row.userId,
          },
        });
      }
    });
    return this.toView(await this.load(row.userId, row.id));
  }

  private async fail(row: ActionRow, attempt: string, code: string): Promise<never> {
    const { count } = await this.prisma.chatPendingAction.updateMany({
      where: this.mine(row, attempt),
      data: { status: 'FAILED', errorCode: code },
    });
    if (count === 1) {
      await this.refund(row.id);
      await this.audit('CHAT_ACTION_FAILED', row.userId, row.id);
    }
    throw this.failureFor(code);
  }

  /** Vence antes de começar um agendamento novo (retomada de CONFIRMING depois de `expiresAt`): 410. */
  private async expire(row: ActionRow, attempt: string): Promise<never> {
    const { count } = await this.prisma.chatPendingAction.updateMany({
      where: this.mine(row, attempt),
      data: { status: 'EXPIRED' },
    });
    if (count === 1) await this.refund(row.id);
    throw chatActionExpired();
  }

  /** CONFIRMING -> PENDING só para a tentativa dona; a cota da ação volta junto. */
  private async release(row: ActionRow, attempt: string): Promise<void> {
    const { count } = await this.prisma.chatPendingAction.updateMany({
      where: this.mine(row, attempt),
      data: { status: 'PENDING' },
    });
    if (count === 1) await this.refund(row.id);
  }

  private failureFor(code: string | null) {
    return code === CHAT_ACTION_ERROR_CODES.quietHours ? chatActionQuietHours() : chatActionStale();
  }

  /** O post sumiu, mudou de estado ou o horário saiu da janela entre a checagem e o agendamento. */
  private isStale(error: unknown): boolean {
    if (error instanceof NotFoundException || error instanceof BadRequestException) return true;
    if (error instanceof ConflictException) {
      const body = error.getResponse() as { code?: string };
      return body.code === 'SALES_POST_NOT_DRAFT';
    }
    return false;
  }

  private mapUndoError(error: unknown): unknown {
    if (error instanceof NotFoundException) return chatActionNotUndoable();
    if (error instanceof ConflictException) {
      const code = (error.getResponse() as { code?: string }).code;
      if (code === 'SALES_POST_NOT_CANCELABLE' || code === 'SALES_POST_CANCEL_TOO_LATE') {
        return chatActionNotUndoable();
      }
    }
    return error;
  }

  // --- leitura ---

  private async load(userId: string, id: string): Promise<ActionRow> {
    // `where: { id, userId }`: ação de outro usuário é 404, nunca 403 (não revela existência).
    const row = await this.prisma.chatPendingAction.findFirst({ where: { id, userId } });
    if (!row) throw chatActionNotFound();
    return row as ActionRow;
  }

  /** Expira de forma preguiçosa: PENDING vencida vira EXPIRED (a purga também apaga as terminais). */
  private async expireIfNeeded(row: ActionRow): Promise<ActionRow> {
    if (row.status !== 'PENDING' || row.expiresAt.getTime() > Date.now()) return row;
    await this.prisma.chatPendingAction.updateMany({
      where: { id: row.id, userId: row.userId, status: 'PENDING', expiresAt: { lte: new Date() } },
      data: { status: 'EXPIRED' },
    });
    return { ...row, status: 'EXPIRED' };
  }

  private storedFingerprint(row: ActionRow): string | null {
    const value = row.result;
    if (!value || typeof value !== 'object') return null;
    const fingerprint = (value as Record<string, unknown>).contentFingerprint;
    return typeof fingerprint === 'string' ? fingerprint : null;
  }

  private parseParams(row: ActionRow): ScheduleParams | null {
    const tool = chatToolNameSchema.safeParse(row.tool);
    if (!tool.success || tool.data !== 'agendar_post') return null;
    const parsed = CHAT_TOOLS.agendar_post.params.safeParse(row.params);
    if (!parsed.success) return null;
    const scheduledAt = new Date(parsed.data.scheduledAt);
    return Number.isNaN(scheduledAt.getTime()) ? null : { postId: parsed.data.postId, scheduledAt };
  }

  private async toView(row: ActionRow): Promise<ChatActionView> {
    const tool = chatToolNameSchema.parse(row.tool);
    const params = this.parseParams(row);
    let summary: ChatActionView['summary'] = null;
    if (params) {
      const post = (await this.prisma.salesPost.findFirst({
        where: { id: params.postId, userId: row.userId },
        select: ACTION_POST_SELECT,
      })) as ActionPost | null;
      if (post) summary = buildActionSummary(post, params.scheduledAt, this.zapiPolicy.get());
    }
    return {
      id: row.id,
      tool,
      status: row.status,
      summary,
      expiresAt: row.expiresAt.toISOString(),
      undoableUntil:
        row.status === 'CONFIRMED' && params ? undoableUntil(params.scheduledAt) : null,
      result: this.parseResult(row.result),
    };
  }

  private parseResult(value: unknown): ChatActionView['result'] {
    if (!value || typeof value !== 'object') return null;
    const { postId, status, scheduledAt } = value as Record<string, unknown>;
    if (
      typeof postId !== 'string' ||
      typeof status !== 'string' ||
      typeof scheduledAt !== 'string'
    ) {
      return null;
    }
    return { postId, status, scheduledAt };
  }

  private async audit(action: string, userId: string, id: string): Promise<void> {
    try {
      await this.prisma.auditLog.create({
        data: { action, entity: 'ChatPendingAction', entityId: id, userId },
      });
    } catch (error) {
      this.logger.warn(`audit ${action} falhou: ${error instanceof Error ? error.name : 'erro'}`);
    }
  }
}
