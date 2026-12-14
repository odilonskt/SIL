import { Injectable } from '@nestjs/common';
import { BadRequestException } from '@nestjs/common';
import { assertScheduleWithinBounds } from '../../automation/schedule-window';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { ZapiPolicyProvider } from '../../zapi/infrastructure/zapi-policy.provider';
import {
  PendingActionRefusedError,
  PendingActionStore,
  type PendingActionContext,
} from '../agent/chat-ports';
import {
  CHAT_ACTION_MAX_PENDING,
  CHAT_ACTION_TTL_MS,
  CHAT_TOOLS,
  type ChatToolName,
} from '../contract';
import {
  ACTION_POST_SELECT,
  postContentFingerprint,
  zapiWouldBeQuiet,
  type ActionPost,
} from './chat-action-post';

const REFUSALS = {
  invalid: 'ACAO_PARAMETROS_INVALIDOS',
  post: 'ACAO_POST_INVALIDO',
  quiet: 'ACAO_HORARIO_SILENCIO',
  limit: 'ACAO_TETO_PENDENTES',
} as const;

/**
 * Ações pendentes em `ChatPendingAction` (BR-CHAT-016). A proposta só valida e grava a linha PENDING: não agenda,
 * não enfileira, não cria nada no post. `userId` vem só da sessão e nunca entra em `params`.
 */
@Injectable()
export class PrismaPendingActionStore extends PendingActionStore {
  constructor(
    private readonly prisma: PrismaService,
    private readonly zapiPolicy: ZapiPolicyProvider,
  ) {
    super();
  }

  async create(
    userId: string,
    tool: ChatToolName,
    params: Record<string, unknown>,
    ctx?: PendingActionContext,
  ): Promise<string> {
    if (tool !== 'agendar_post') {
      throw new PendingActionRefusedError(REFUSALS.invalid, 'Esta ação ainda não é suportada.');
    }
    const parsed = CHAT_TOOLS.agendar_post.params.safeParse(params);
    if (!parsed.success) {
      throw new PendingActionRefusedError(REFUSALS.invalid, 'Parâmetros da ação inválidos.');
    }
    const scheduledAt = this.parseScheduledAt(parsed.data.scheduledAt);

    // Dono e DRAFT na própria query: post alheio ou inexistente dá a mesma recusa, sem criar nada.
    const post = (await this.prisma.salesPost.findFirst({
      where: { id: parsed.data.postId, userId, status: 'DRAFT' },
      select: ACTION_POST_SELECT,
    })) as ActionPost | null;
    if (!post) {
      throw new PendingActionRefusedError(
        REFUSALS.post,
        'Rascunho não encontrado. Use listar_rascunhos para ver os ids válidos.',
      );
    }
    if (post.targets.length === 0) {
      throw new PendingActionRefusedError(
        REFUSALS.post,
        'Este rascunho ainda não tem canal de destino. Peça ao usuário para escolher os canais no rascunho antes de agendar.',
      );
    }
    if (zapiWouldBeQuiet(post, scheduledAt, this.zapiPolicy.get())) {
      throw new PendingActionRefusedError(
        REFUSALS.quiet,
        'Esse horário cai na janela de silêncio dos grupos de WhatsApp. Peça outro horário ao usuário.',
      );
    }

    const now = new Date();
    const pending = await this.prisma.chatPendingAction.count({
      where: { userId, status: 'PENDING', expiresAt: { gt: now } },
    });
    if (pending >= CHAT_ACTION_MAX_PENDING) {
      throw new PendingActionRefusedError(
        REFUSALS.limit,
        'O usuário já tem ações aguardando confirmação demais. Peça para confirmar ou cancelar as pendentes.',
      );
    }

    const created = await this.prisma.chatPendingAction.create({
      data: {
        userId,
        conversationId: ctx?.conversationId ?? null,
        tool,
        // Só os campos do schema, normalizados: nunca userId nem texto livre.
        params: { postId: parsed.data.postId, scheduledAt: scheduledAt.toISOString() },
        // Dado interno fora de `params` (que o contrato reparseia em modo estrito): impressão digital do conteúdo
        // que o usuário vai ver no resumo. `result` está vazio até a confirmação, que o sobrescreve.
        result: { contentFingerprint: postContentFingerprint(post) },
        expiresAt: new Date(now.getTime() + CHAT_ACTION_TTL_MS),
      },
      select: { id: true },
    });
    return created.id;
  }

  private parseScheduledAt(raw: string): Date {
    try {
      return assertScheduleWithinBounds(raw);
    } catch (error) {
      if (error instanceof BadRequestException) {
        throw new PendingActionRefusedError(
          REFUSALS.invalid,
          'scheduledAt deve estar entre 1 minuto e 30 dias a partir de agora.',
        );
      }
      throw error;
    }
  }
}
