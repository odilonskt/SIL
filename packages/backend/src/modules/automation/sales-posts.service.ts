import { randomUUID } from 'node:crypto';
import {
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { SalesPostStatus, SocialPlatform } from '../../../generated/prisma/client';
import { activeCouponWhere } from '../coupons/coupon-validity';
import {
  PlanAccessService,
  PLATFORM_NOT_IN_PLAN_MESSAGE,
} from '../shared/plan-access/plan-access.service';
import { PublicationMessageService } from '../content/publication-message.service';
import { CredentialCryptoService } from '../shared/crypto/credential-crypto.service';
import { PrismaService } from '../shared/prisma/prisma.service';
import { CreateSalesPostDto } from './dto/create-sales-post.dto';
import { PublisherRegistryService } from './publishers/publisher-registry.service';
import { DEFAULT_POSTS_LIMIT } from './dto/list-sales-posts-query.dto';
import { SocialPublishResult } from './publishers/social-publisher.interface';
import { ProductCheckService } from './product-check.service';
import { lockUserPublishing, PublishGuardService } from './publish-guard.service';
import { SalesPostDispatchQueueService } from './queue/sales-post-dispatch-queue.service';
import { RetryableDispatchError } from './retryable-dispatch.error';
import { assertScheduleWithinBounds } from './schedule-window';
import { aggregatePostStatus, assertValidSalesPostTransition } from './sales-post-transitions';

// Alvo cuja conexão foi removida (#70): `connection` vem nula, mas a API segue devolvendo o objeto (as telas leem
// `connection.label` e `connection.platform` sem checar nulo). A plataforma vem da cópia gravada na remoção.
const REMOVED_CONNECTION_LABEL = 'Conexão removida';
function keepConnection<T extends { connection?: object | null; platform?: SocialPlatform | null }>(
  target: T,
) {
  return target.connection
    ? target
    : {
        ...target,
        connection: {
          id: null,
          platform: target.platform ?? null,
          label: REMOVED_CONNECTION_LABEL,
          user: null,
        },
      };
}

const POST_SUMMARY_SELECT = {
  id: true,
  message: true,
  imageUrl: true,
  status: true,
  createdAt: true,
  targets: {
    select: {
      status: true,
      sentAt: true,
      errorMessage: true,
      platform: true,
      connection: { select: { platform: true, label: true } },
    },
  },
} as const;

// Detalhe de um post (GET :id): além do resumo, traz o id e o texto de cada destino. O id é o que o `confirm-sent`
// recebe; o texto só sai pronto dentro de `assisted` (destinos ASSISTED, #176) e nunca solto no alvo. A credencial
// da conexão nunca entra em nenhum select desta lista.
// `affiliateLinkId` e `connectionId` entram só para montar o texto final do destino assistido (aviso de afiliado e
// assinatura do canal) e são retirados da resposta.
const POST_DETAIL_SELECT = {
  ...POST_SUMMARY_SELECT,
  affiliateLinkId: true,
  targets: {
    select: {
      ...POST_SUMMARY_SELECT.targets.select,
      id: true,
      connectionId: true,
      message: true,
    },
  },
} as const;

/** O que a API expõe de um destino ASSISTED: o texto final e o deep link que o abre no WhatsApp do dono. */
export interface AssistedDelivery {
  text: string;
  waMeUrl: string;
}

/** Destino de um post com o bloco `assisted` opcional: só os destinos ASSISTED o trazem. */
function withAssisted<T extends object>(
  target: T,
  assisted?: AssistedDelivery,
): T & { assisted?: AssistedDelivery } {
  return assisted ? { ...target, assisted } : target;
}

/** Base do deep link oficial do WhatsApp ("clique para conversa"): abre o app do usuário para ele escolher a conversa. */
const WA_ME_TEXT_URL = 'https://wa.me/?text=';

// Log de publicações de staff: o dono da conexão aparece só com id e nome, e a credencial nunca entra.
// O e-mail é dado pessoal e fica restrito ao ADMIN (ADMIN_LOG_SELECT).
const ANALYST_LOG_SELECT = {
  id: true,
  status: true,
  sentAt: true,
  errorMessage: true,
  platform: true,
  salesPost: { select: { id: true, message: true, createdAt: true } },
  connection: {
    select: {
      id: true,
      platform: true,
      label: true,
      user: { select: { id: true, name: true } },
    },
  },
} as const;

const ADMIN_LOG_SELECT = {
  ...ANALYST_LOG_SELECT,
  connection: {
    select: {
      ...ANALYST_LOG_SELECT.connection.select,
      user: { select: { id: true, name: true, email: true } },
    },
  },
} as const;

// Motivo gravado nos alvos quando o envio não chegou a ser enfileirado (mensagem fixa, sem detalhe do erro).
// Claim por alvo do dispatch (#67): rede de segurança contra worker morto no meio do `publish`. Um alvo com `claimedAt`
// mais velho que isto pode ser reivindicado de novo. Margem interna, não uma política configurável.
const CLAIM_TTL_MS = 5 * 60 * 1000;

// Teto de concorrência do fan-out (#71): `publish` roda em lotes deste tamanho.
const DISPATCH_BATCH_SIZE = 5;

const ENQUEUE_FAILED_MESSAGE = 'Falha ao enfileirar o envio';

// Motivo gravado no alvo quando link, aviso e assinatura sozinhos já passam do limite do canal (nada é enviado cortado).
const TEXT_TOO_LONG_FOR_CHANNEL_MESSAGE = 'Texto acima do limite de caracteres do canal';

// 404 de quem chega depois, ou perde a corrida, ao aprovar ou rejeitar um post que já saiu de DRAFT.
/** Só dá para desfazer um agendamento com pelo menos 60 s de folga. */
const CANCEL_MIN_LEAD_MS = 60_000;

export interface ScheduledPostView {
  id: string;
  status: SalesPostStatus;
  scheduledAt: Date | null;
}

const POST_ALREADY_HANDLED_MESSAGE = 'Este post já foi aprovado, rejeitado ou enviado';

@Injectable()
export class SalesPostsService {
  private readonly logger = new Logger(SalesPostsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly planAccess: PlanAccessService,
    private readonly publisherRegistry: PublisherRegistryService,
    private readonly credentialCrypto: CredentialCryptoService,
    private readonly dispatchQueue: SalesPostDispatchQueueService,
    private readonly publishGuard: PublishGuardService,
    private readonly publicationMessage: PublicationMessageService,
    private readonly productCheck: ProductCheckService,
  ) {}

  async create(userId: string, dto: CreateSalesPostDto) {
    await this.planAccess.assertUserActive(userId);

    if (dto.affiliateLinkId) {
      await this.assertAffiliateLinkUsable(userId, dto.affiliateLinkId);
    }

    const connections = await this.prisma.socialConnection.findMany({
      where: { id: { in: dto.connectionIds }, userId, isActive: true },
      select: { id: true, label: true, platform: true },
    });

    if (connections.length !== dto.connectionIds.length) {
      throw new NotFoundException('Uma ou mais conexões selecionadas não foram encontradas');
    }

    // Plataforma fora do plano (#307, Fase 2): 403 antes de criar o post ou os alvos.
    await this.planAccess.assertCanUsePlatforms(
      userId,
      connections.map((connection) => connection.platform),
    );

    // Só https sai no feed e nos canais. O monitor chama aqui sem passar pelo DTO, e há loja que devolve `http:` ou `//`.
    const upgraded = dto.imageUrl?.replace(/^(http:)?\/\//i, 'https://');
    const imageUrl = upgraded && /^https:\/\//i.test(upgraded) ? upgraded : undefined;

    // Sob a trava por usuário, numa transação só: cota (#63, sem estourar em paralelo) e o intervalo mínimo por canal
    // do composer (#68, 429 CADENCE_TOO_SOON), antes de criar.
    const salesPost = await this.prisma.$transaction(async (tx) => {
      await lockUserPublishing(tx, userId);
      await this.planAccess.assertCanPublish(userId, tx);
      const when = new Date();
      const pacing = await this.planAccess.getChannelPacing(userId);
      await this.publishGuard.assertCadence(tx, {
        userId,
        targets: connections,
        when,
        minIntervalMinutes: pacing.minIntervalMinutes ?? undefined,
      });
      await this.publishGuard.assertDailyCap(tx, {
        userId,
        targets: connections,
        when,
        maxPostsPerDay: pacing.maxPostsPerDay,
      });
      return tx.salesPost.create({
        data: {
          userId,
          message: dto.message,
          imageUrl,
          affiliateLinkId: dto.affiliateLinkId,
          status: 'SCHEDULED',
          targets: {
            create: connections.map((connection) => ({
              connectionId: connection.id,
              status: 'SCHEDULED',
            })),
          },
        },
        select: { id: true },
      });
    });

    await this.enqueueOrFail(salesPost.id);

    return this.findOne(userId, salesPost.id);
  }

  /**
   * Rascunho do chat (BR-CHAT-014): só `DRAFT`, sem alvos, sem cota nem fila; o link e o aviso de afiliado entram no
   * texto final pelo `affiliateLinkId` (BR-PUB-010). Idempotente por link: repetir devolve o DRAFT aberto do chat
   * (sem acumular). "Do chat" = chave `chat-draft:<link>[:<id>]`, sem campanha e sem alvos: um DRAFT do composer ou de
   * campanha do mesmo link nunca é devolvido. Leitura + criação sob a trava por usuário (`lockUserPublishing`), então
   * duas chamadas concorrentes não duplicam; cada rascunho leva chave própria (sufixo), logo não há P2002 nem chave
   * presa a um post que já saiu de DRAFT.
   */
  async createChatDraft(
    userId: string,
    input: { message: string; affiliateLinkId: string },
  ): Promise<{ id: string; message: string; created: boolean }> {
    await this.planAccess.assertUserActive(userId);
    await this.assertAffiliateLinkUsable(userId, input.affiliateLinkId);

    const keyPrefix = `chat-draft:${input.affiliateLinkId}`;
    const select = { id: true, message: true } as const;
    return this.prisma.$transaction(async (tx) => {
      await lockUserPublishing(tx, userId);
      const open = await tx.salesPost.findFirst({
        where: {
          userId,
          affiliateLinkId: input.affiliateLinkId,
          status: 'DRAFT',
          campaignId: null,
          targets: { none: {} },
          idempotencyKey: { startsWith: keyPrefix },
        },
        orderBy: { createdAt: 'desc' },
        select,
      });
      if (open) return { ...open, created: false };
      const row = await tx.salesPost.create({
        data: {
          userId,
          message: input.message,
          affiliateLinkId: input.affiliateLinkId,
          status: 'DRAFT',
          idempotencyKey: `${keyPrefix}:${randomUUID()}`,
        },
        select,
      });
      return { ...row, created: true };
    });
  }

  /**
   * Se o enfileiramento falhar (ex.: Redis fora do ar), o post já está SCHEDULED no banco e ficaria assim para
   * sempre, sem nenhum job para enviá-lo (#60). Fecha como FAILED, com o motivo, e devolve um erro claro: o
   * usuário vê que não saiu e pode tentar de novo. O erro original só vai para o log.
   */
  async enqueueOrFail(salesPostId: string, runAt?: Date): Promise<void> {
    try {
      await (runAt
        ? this.dispatchQueue.enqueue(salesPostId, runAt)
        : this.dispatchQueue.enqueue(salesPostId));
    } catch (error) {
      this.logger.error(
        `sales post ${salesPostId}: falha ao enfileirar o envio: ${error instanceof Error ? error.message : String(error)}`,
      );
      try {
        await this.prisma.$transaction([
          this.prisma.salesPostTarget.updateMany({
            where: { salesPostId, status: 'SCHEDULED' },
            data: { status: 'FAILED', errorMessage: ENQUEUE_FAILED_MESSAGE },
          }),
          this.prisma.salesPost.updateMany({
            where: { id: salesPostId, status: 'SCHEDULED' },
            data: { status: 'FAILED' },
          }),
        ]);
      } catch (markError) {
        this.logger.error(
          `sales post ${salesPostId}: também falhou ao marcar como FAILED: ${markError instanceof Error ? markError.message : String(markError)}`,
        );
      }
      throw new ServiceUnavailableException(
        'Não foi possível enfileirar o envio agora. Tente novamente em instantes.',
      );
    }
  }

  async findAll(
    userId: string,
    status?: SalesPostStatus,
    limit = DEFAULT_POSTS_LIMIT,
    connectionId?: string,
    platform?: SocialPlatform,
  ) {
    const posts = await this.prisma.salesPost.findMany({
      // O escopo entra no `where`, antes do `take`: posts de outros canais não escondem os da plataforma.
      where: {
        userId,
        ...(status ? { status } : {}),
        ...(connectionId || platform
          ? {
              targets: {
                some: {
                  ...(connectionId ? { connectionId } : {}),
                  // `platform` do alvo cobre a conexão removida (connectionId nulo, #70).
                  ...(platform ? { OR: [{ connection: { platform } }, { platform }] } : {}),
                },
              },
            }
          : {}),
      },
      select: POST_SUMMARY_SELECT,
      orderBy: { createdAt: 'desc' },
      take: Math.min(Math.max(1, limit), DEFAULT_POSTS_LIMIT),
    });
    return posts.map((post) => ({ ...post, targets: post.targets.map(keepConnection) }));
  }

  /**
   * Visão de admin: log de publicações de todos os bots/canais da
   * plataforma, de todos os usuários — sucesso/falha por plataforma,
   * pra análise/auditoria cross-user (não fica restrito a um dono só).
   *
   * O e-mail do dono da conexão só vai para ADMIN. O papel é relido do banco (o `role` do JWT vale 7 dias e
   * pode estar velho; o RolesGuard também o relê) e, sem `viewerId` (ex.: bot do Discord), vale o mínimo.
   */
  async findAllLogsForAdmin(
    platform?: SocialPlatform,
    status?: SalesPostStatus,
    viewerId?: string,
  ) {
    const query = {
      where: {
        ...(platform ? { OR: [{ connection: { platform } }, { platform }] } : {}),
        ...(status ? { status } : {}),
      },
      orderBy: { id: 'desc' as const },
      take: 200,
    };

    const rows = (await this.isAdmin(viewerId))
      ? await this.prisma.salesPostTarget.findMany({ ...query, select: ADMIN_LOG_SELECT })
      : await this.prisma.salesPostTarget.findMany({ ...query, select: ANALYST_LOG_SELECT });
    return rows.map(keepConnection);
  }

  private async isAdmin(userId?: string): Promise<boolean> {
    if (!userId) {
      return false;
    }
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { role: true },
    });
    return user?.role === 'ADMIN';
  }

  async findOne(userId: string, id: string) {
    const salesPost = await this.prisma.salesPost.findFirst({
      where: { id, userId },
      select: POST_DETAIL_SELECT,
    });

    if (!salesPost) {
      throw new NotFoundException('Post não encontrado');
    }

    const { targets, affiliateLinkId, ...post } = salesPost;
    return {
      ...post,
      targets: await Promise.all(
        targets.map(async ({ message, connectionId, ...rawTarget }) => {
          const target = keepConnection(rawTarget);
          if (target.status !== 'ASSISTED') {
            return withAssisted(target);
          }
          // O mesmo texto final que o envio monta (aviso de afiliado, assinatura e limite do canal, BR-PUB-010 e
          // BR-PUB-011): o que o dono copia para o grupo não pode ser mais pobre do que o que sairia por API.
          const composed = await this.publicationMessage.forTarget(
            userId,
            { connectionId, platform: target.connection?.platform ?? target.platform },
            {
              text: message ?? post.message,
              affiliate: Boolean(affiliateLinkId),
              hasImage: Boolean(post.imageUrl),
            },
          );
          return withAssisted(target, this.buildAssisted(composed.text));
        }),
      ),
    };
  }

  /**
   * Deep link do destino assistido (#176) para o texto final já composto (o mesmo que um publisher receberia, com o
   * `?t=<targetId>` do destino, o aviso de afiliado e a assinatura). `encodeURIComponent` codifica
   * em UTF-8 (emoji), `\n` vira `%0A` e `&` vira `%26`. Texto puro: sem HTML nem Markdown de outro canal.
   */
  private buildAssisted(text: string): AssistedDelivery {
    return { text, waMeUrl: WA_ME_TEXT_URL + encodeURIComponent(text) };
  }

  /**
   * Confirmação do dono de que enviou um destino assistido (#176): ASSISTED -> SENT, com a data da confirmação.
   * Compare-and-set escopado pelo dono (`salesPost: { userId }`): quem não é dono, ou erra o par post/destino, leva
   * 404 sem nada mudar e sem saber se o post existe; destino que já não está ASSISTED leva 409. "Enviado" aqui é
   * declaração do usuário: o sistema não sabe se a mensagem chegou ao grupo. Depois, a agregação fecha o post.
   */
  async confirmAssistedSent(userId: string, salesPostId: string, targetId: string) {
    const { count } = await this.prisma.salesPostTarget.updateMany({
      where: { id: targetId, salesPostId, status: 'ASSISTED', salesPost: { userId } },
      data: { status: 'SENT', sentAt: new Date() },
    });

    if (count !== 1) {
      // Diferencia 404 de 409 só dentro do que é do dono: a mesma consulta, escopada, nunca confirma o que é de outro.
      const existing = await this.prisma.salesPostTarget.findFirst({
        where: { id: targetId, salesPostId, salesPost: { userId } },
        select: { status: true },
      });
      if (!existing) {
        throw new NotFoundException('Destino não encontrado');
      }
      throw new ConflictException('Este destino não está aguardando confirmação de envio');
    }

    const salesPost = await this.prisma.salesPost.findFirst({
      where: { id: salesPostId, userId },
      select: { status: true },
    });
    const allTargets = await this.prisma.salesPostTarget.findMany({
      where: { salesPostId },
      select: { status: true },
    });
    const nextStatus = aggregatePostStatus(allTargets.map((target) => target.status));

    if (salesPost && nextStatus !== null && nextStatus !== salesPost.status) {
      assertValidSalesPostTransition(salesPost.status, nextStatus);
      // O post sai de ASSISTED (ou de SCHEDULED, se a confirmação chegou antes do fechamento do dispatch).
      await this.prisma.salesPost.updateMany({
        where: { id: salesPostId, userId, status: { in: ['SCHEDULED', 'ASSISTED'] } },
        data: { status: nextStatus },
      });
    }

    return this.findOne(userId, salesPostId);
  }

  async approve(userId: string, id: string) {
    await this.planAccess.assertUserActive(userId);
    const salesPost = await this.getOwnedDraft(userId, id);

    // Reverifica no momento da aprovação (não só na criação do rascunho):
    // um canal pode ter sido desconectado/desativado nesse meio-tempo.
    const usableConnections = await this.prisma.socialConnection.findMany({
      where: {
        id: { in: salesPost.targets.map((target) => target.connectionId).filter(Boolean) },
        userId,
        isActive: true,
      },
      select: { id: true, label: true },
    });

    if (usableConnections.length !== salesPost.targets.length) {
      throw new ForbiddenException(
        'Uma ou mais conexões deste post foram desativadas ou não pertencem mais a você',
      );
    }

    await this.assertCouponStillValid(userId, salesPost);

    assertValidSalesPostTransition(salesPost.status, 'SCHEDULED');

    // Rascunho criado por chave de API (MCP): aprovar em lote não pode furar o intervalo nem o teto do canal.
    await this.leaveDraft(
      userId,
      id,
      'SCHEDULED',
      salesPost.apiKeyId ? usableConnections : undefined,
      salesPost.apiKeyId ? salesPost.affiliateLinkId : undefined,
    );

    await this.enqueueOrFail(id);

    return this.findOne(userId, id);
  }

  /**
   * Agenda um rascunho para `scheduledAt` (chat, BR-CHAT-016): mesmas checagens do `approve` (dono, plano, plataformas,
   * cota, conexões, cupom) mais cadência e teto diário avaliados em `scheduledAt`. CAS em DRAFT; o job entra com
   * `runAt`. Repetir com o mesmo `scheduledAt` num post já SCHEDULED devolve sucesso e garante o job de despacho
   * (o `enqueue` mantém o job existente). `commitRef` (opcional) é a identidade de quem agenda, gravada em
   * `idempotencyKey` no mesmo CAS: com ela, só o replay do mesmo agendador conta como sucesso.
   */
  async scheduleDraft(
    userId: string,
    id: string,
    scheduledAt: Date,
    commitRef?: string,
  ): Promise<ScheduledPostView> {
    await this.planAccess.assertUserActive(userId);
    const post = await this.prisma.salesPost.findFirst({
      where: { id, userId },
      select: {
        id: true,
        message: true,
        status: true,
        scheduledAt: true,
        idempotencyKey: true,
        affiliateLinkId: true,
        apiKeyId: true,
        targets: { select: { connectionId: true, message: true } },
      },
    });
    if (!post) {
      throw new NotFoundException('Post não encontrado');
    }
    if (
      post.status === 'SCHEDULED' &&
      post.scheduledAt?.getTime() === scheduledAt.getTime() &&
      (commitRef === undefined || post.idempotencyKey === commitRef)
    ) {
      // O commit pode ter saído sem o job (queda entre a transação e o enqueue): repõe antes de confirmar.
      await this.enqueueOrFail(id, post.scheduledAt);
      return { id: post.id, status: 'SCHEDULED', scheduledAt: post.scheduledAt };
    }
    if (post.status !== 'DRAFT') {
      throw this.conflict('SALES_POST_NOT_DRAFT', POST_ALREADY_HANDLED_MESSAGE);
    }
    assertScheduleWithinBounds(scheduledAt);

    const connections = await this.prisma.socialConnection.findMany({
      where: {
        id: { in: post.targets.map((target) => target.connectionId).filter(Boolean) },
        userId,
        isActive: true,
      },
      select: { id: true, label: true, platform: true },
    });
    if (connections.length !== post.targets.length) {
      throw new ForbiddenException(
        'Uma ou mais conexões deste post foram desativadas ou não pertencem mais a você',
      );
    }
    await this.planAccess.assertCanUsePlatforms(
      userId,
      connections.map((connection) => connection.platform),
    );
    await this.assertCouponStillValid(userId, post);

    await this.prisma.$transaction(async (tx) => {
      await lockUserPublishing(tx, userId);
      await this.planAccess.assertCanPublish(userId, tx);
      if (post.apiKeyId && post.affiliateLinkId) {
        await this.publishGuard.assertNoDuplicate(tx, {
          userId,
          affiliateLinkId: post.affiliateLinkId,
          targets: connections,
          now: scheduledAt,
        });
      }
      const pacing = await this.planAccess.getChannelPacing(userId);
      await this.publishGuard.assertCadence(tx, {
        userId,
        targets: connections,
        when: scheduledAt,
        minIntervalMinutes: pacing.minIntervalMinutes ?? undefined,
      });
      await this.publishGuard.assertDailyCap(tx, {
        userId,
        targets: connections,
        when: scheduledAt,
        maxPostsPerDay: pacing.maxPostsPerDay,
        includeLater: true,
      });
      const { count } = await tx.salesPost.updateMany({
        where: { id, userId, status: 'DRAFT' },
        data: {
          status: 'SCHEDULED',
          scheduledAt,
          ...(commitRef ? { idempotencyKey: commitRef } : {}),
        },
      });
      if (count !== 1) {
        throw this.conflict('SALES_POST_NOT_DRAFT', POST_ALREADY_HANDLED_MESSAGE);
      }
      await tx.salesPostTarget.updateMany({
        where: { salesPostId: id, status: 'DRAFT' },
        data: { status: 'SCHEDULED' },
      });
      await tx.auditLog.create({
        data: { action: 'SALES_POST_APPROVED', entity: 'SalesPost', entityId: id, userId },
      });
    });

    await this.enqueueOrFail(id, scheduledAt);
    return { id, status: 'SCHEDULED', scheduledAt };
  }

  /**
   * Desfaz um agendamento (SCHEDULED -> CANCELED) enquanto nenhum alvo foi reivindicado ou enviado e faltam pelo menos
   * 60 s. CAS no próprio `updateMany`; depois remove o job (best effort: o dispatch ignora post não SCHEDULED).
   */
  async cancelScheduled(userId: string, id: string): Promise<ScheduledPostView> {
    const post = await this.prisma.salesPost.findFirst({
      where: { id, userId },
      select: { id: true, status: true, scheduledAt: true },
    });
    if (!post) {
      throw new NotFoundException('Post não encontrado');
    }
    assertValidSalesPostTransition(post.status, 'CANCELED');
    if (post.status !== 'SCHEDULED') {
      throw this.conflict('SALES_POST_NOT_CANCELABLE', 'Este post não está agendado');
    }
    const cutoff = new Date(Date.now() + CANCEL_MIN_LEAD_MS);
    if (!post.scheduledAt || post.scheduledAt < cutoff) {
      throw this.conflict(
        'SALES_POST_CANCEL_TOO_LATE',
        'Faltam menos de 60 segundos para o envio: não dá mais para cancelar',
      );
    }

    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.salesPost.updateMany({
        where: {
          id,
          userId,
          status: 'SCHEDULED',
          scheduledAt: { gte: cutoff },
          targets: {
            none: {
              OR: [
                { claimedAt: { not: null } },
                { sentAt: { not: null } },
                { status: { notIn: ['SCHEDULED', 'CANCELED'] } },
              ],
            },
          },
        },
        data: { status: 'CANCELED' },
      });
      if (count !== 1) {
        throw this.conflict(
          'SALES_POST_NOT_CANCELABLE',
          'O envio já começou ou terminou: não dá mais para cancelar',
        );
      }
      await tx.salesPostTarget.updateMany({
        where: { salesPostId: id, status: 'SCHEDULED' },
        data: { status: 'CANCELED' },
      });
      await tx.auditLog.create({
        data: { action: 'SALES_POST_CANCELED', entity: 'SalesPost', entityId: id, userId },
      });
    });

    try {
      await this.dispatchQueue.remove(id);
    } catch (error) {
      this.logger.warn(
        `sales post ${id}: cancelado, mas não removeu o job: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
    return { id, status: 'CANCELED', scheduledAt: post.scheduledAt };
  }

  private conflict(code: string, message: string): ConflictException {
    return new ConflictException({ statusCode: 409, error: 'Conflict', code, message });
  }

  async reject(userId: string, id: string) {
    const salesPost = await this.getOwnedDraft(userId, id);
    assertValidSalesPostTransition(salesPost.status, 'CANCELED');

    await this.leaveDraft(userId, id, 'CANCELED');

    return this.findOne(userId, id);
  }

  /**
   * BR-COUP-001: rascunho aprovado depois do vencimento do cupom não sai com o texto antigo. O rascunho guarda só o
   * texto final (sem marca de onde está o cupom), então só recusa quando o cupom do link do post venceu (ou foi
   * pausado) E o código dele aparece no texto de algum destino. Cupom do link que não está no texto não bloqueia.
   */
  private async assertCouponStillValid(
    userId: string,
    salesPost: {
      message: string;
      affiliateLinkId: string | null;
      targets: { message: string | null }[];
    },
  ): Promise<void> {
    if (!salesPost.affiliateLinkId) {
      return;
    }
    const link = await this.prisma.affiliateLink.findFirst({
      where: { id: salesPost.affiliateLinkId, userId, couponId: { not: null } },
      select: { coupon: { select: { code: true } } },
    });
    const code = link?.coupon?.code;
    if (!code) {
      return;
    }
    const texts = [salesPost.message, ...salesPost.targets.map((target) => target.message ?? '')];
    if (!texts.some((text) => text.includes(code))) {
      return;
    }
    const stillValid = await this.prisma.affiliateLink.findFirst({
      where: { id: salesPost.affiliateLinkId, userId, coupon: activeCouponWhere(new Date()) },
      select: { id: true },
    });
    if (!stillValid) {
      throw new ConflictException(
        'O cupom deste rascunho venceu ou foi pausado. Rejeite o rascunho e gere outro sem o cupom',
      );
    }
  }

  private async getOwnedDraft(userId: string, id: string) {
    const salesPost = await this.prisma.salesPost.findFirst({
      where: { id, userId },
      select: {
        id: true,
        message: true,
        imageUrl: true,
        status: true,
        affiliateLinkId: true,
        apiKeyId: true,
        targets: { select: { connectionId: true, message: true } },
      },
    });

    if (!salesPost) {
      throw new NotFoundException('Post não encontrado');
    }
    if (salesPost.status !== 'DRAFT') {
      throw new NotFoundException(POST_ALREADY_HANDLED_MESSAGE);
    }

    return salesPost;
  }

  /**
   * Sai de DRAFT com compare-and-set (#67): `status: 'DRAFT'` no `where` faz quem perde a corrida (duas aprovações, ou
   * aprovar e rejeitar ao mesmo tempo) levar 404 sem enfileirar nada. Post e alvos mudam na mesma transação, e os
   * alvos só se o post foi de fato reivindicado: o estado nunca fica pela metade.
   */
  private async leaveDraft(
    userId: string,
    id: string,
    next: 'SCHEDULED' | 'CANCELED',
    pacedTargets?: { id: string; label: string }[],
    dedupeLinkId?: string | null,
  ): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      // Só no rascunho de IA: o horário do envio, e não o da criação, é o que ocupa o canal nas próximas checagens.
      let sendAt: Date | undefined;
      if (next === 'SCHEDULED') {
        // A cota é consumida ao sair de DRAFT (#63): contada sob a trava do usuário, na transação da transição.
        await lockUserPublishing(tx, userId);
        await this.planAccess.assertCanPublish(userId, tx);
        if (pacedTargets) {
          const when = new Date();
          sendAt = when;
          // BR-USER-010: dois rascunhos da IA com textos diferentes não podem mandar o mesmo link ao mesmo canal.
          if (dedupeLinkId) {
            await this.publishGuard.assertNoDuplicate(tx, {
              userId,
              affiliateLinkId: dedupeLinkId,
              targets: pacedTargets,
              now: when,
            });
          }
          const pacing = await this.planAccess.getChannelPacing(userId);
          await this.publishGuard.assertCadence(tx, {
            userId,
            targets: pacedTargets,
            when,
            minIntervalMinutes: pacing.minIntervalMinutes ?? undefined,
          });
          await this.publishGuard.assertDailyCap(tx, {
            userId,
            targets: pacedTargets,
            when,
            maxPostsPerDay: pacing.maxPostsPerDay,
          });
        }
      }
      const { count } = await tx.salesPost.updateMany({
        where: { id, userId, status: 'DRAFT' },
        data: { status: next, ...(sendAt && { scheduledAt: sendAt }) },
      });
      if (count !== 1) {
        throw new NotFoundException(POST_ALREADY_HANDLED_MESSAGE);
      }
      await tx.salesPostTarget.updateMany({
        where: { salesPostId: id, status: 'DRAFT' },
        data: { status: next },
      });
      // Trilha de quem aprovou ou rejeitou (#74), na mesma transação: não existe mudança sem registro nem o inverso.
      // Registra a decisão do usuário; se o enqueue falhar depois, o post vira FAILED com o motivo (`enqueueOrFail`) e a
      // aprovação continua sendo um fato.
      await tx.auditLog.create({
        data: {
          action: next === 'SCHEDULED' ? 'SALES_POST_APPROVED' : 'SALES_POST_REJECTED',
          entity: 'SalesPost',
          entityId: id,
          userId,
        },
      });
    });
  }

  /**
   * Um link de afiliado só pode ser usado num post por quem o gerou (evita
   * IDOR: anexar o link de outro usuário e aparecer no feed público em nome
   * dele), e se o link aponta pra um produto, esse produto precisa estar
   * APPROVED — nunca divulgamos algo ainda em análise/rejeitado.
   */
  private async assertAffiliateLinkUsable(userId: string, affiliateLinkId: string) {
    const affiliateLink = await this.prisma.affiliateLink.findFirst({
      where: { id: affiliateLinkId, userId },
      select: { product: { select: { status: true } } },
    });

    if (!affiliateLink) {
      throw new NotFoundException('Link de afiliado não encontrado');
    }

    if (affiliateLink.product && affiliateLink.product.status !== 'APPROVED') {
      throw new ForbiddenException(
        'O produto vinculado a este link ainda não foi aprovado para divulgação',
      );
    }
  }

  getPublicFeed() {
    return this.prisma.salesPost.findMany({
      where: {
        targets: {
          some: { status: 'SENT', connection: { platform: 'SAAS_FEED' } },
        },
      },
      select: {
        id: true,
        message: true,
        imageUrl: true,
        createdAt: true,
        affiliateLink: {
          select: { generatedUrl: true, marketplace: true },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
  }

  /**
   * Chamado pelo worker da fila `sales-post-dispatch` (ver
   * SalesPostDispatchProcessor). Seguro para retry do BullMQ: só processa
   * alvos SCHEDULED (SENT nunca é reenviado, FAILED é permanente) e cada alvo
   * é isolado, então o resultado de um canal nunca se perde por causa de outro.
   * Alvo com falha transitória fica SCHEDULED e o job lança
   * `RetryableDispatchError` (depois de gravar tudo) para o BullMQ retentar;
   * na última tentativa ele vira FAILED.
   */
  async dispatch(salesPostId: string, correlationId?: string, isLastAttempt = false) {
    const salesPost = await this.prisma.salesPost.findUnique({
      where: { id: salesPostId },
      select: {
        userId: true,
        status: true,
        message: true,
        imageUrl: true,
        affiliateLinkId: true,
        user: { select: { isActive: true } },
        targets: {
          where: { status: 'SCHEDULED' },
          select: {
            id: true,
            connectionId: true,
            message: true,
            connection: {
              select: { platform: true, credential: true, isActive: true, viaPlatformBot: true },
            },
          },
        },
      },
    });

    if (!salesPost) {
      this.logger.warn(`[${correlationId}] sales post ${salesPostId} não existe mais`);
      return;
    }

    // Só post SCHEDULED publica (#67). Com approve e reject em compare-and-set um post cancelado não chega a ter job,
    // mas ainda existe job de post que já saiu de SCHEDULED: duplicado depois de finalizar, ou fechado como FAILED por
    // `enqueueOrFail` quando o add chegou ao Redis mesmo assim. Publicar nesses casos contradiria o que a API já
    // respondeu ao usuário.
    if (salesPost.status !== 'SCHEDULED') {
      this.logger.warn(
        `[${correlationId}] sales post ${salesPostId} está ${salesPost.status}, não SCHEDULED; nada a publicar`,
      );
      return;
    }

    // Plataformas liberadas pelo plano do dono (#307, Fase 2), lidas ANTES do claim: se a leitura falhar o job é
    // reexecutado sem deixar alvos reivindicados. `null` = sem assinatura válida: essa decisão não é desta checagem.
    const enabledPlatforms = await this.planAccess.getEnabledPlatforms(salesPost.userId);

    // Claim atômico por alvo (#67): compare-and-set em status SCHEDULED e claimedAt nulo ou expirado, antes de chamar
    // `publish`. Dois dispatch do mesmo post ao mesmo tempo (dois workers, ou o sweeper reenfileirando) nunca publicam
    // duas vezes no mesmo alvo: quem perde o claim (count !== 1) pula o alvo, a outra execução é a dona dele.
    const claimStartedAt = new Date();
    const claimTtlCutoff = new Date(claimStartedAt.getTime() - CLAIM_TTL_MS);
    const claimResults = await Promise.all(
      salesPost.targets.map(async (target) => {
        const { count } = await this.prisma.salesPostTarget.updateMany({
          where: {
            id: target.id,
            status: 'SCHEDULED',
            OR: [{ claimedAt: null }, { claimedAt: { lt: claimTtlCutoff } }],
          },
          data: { claimedAt: claimStartedAt },
        });
        return { target, claimed: count === 1 };
      }),
    );
    const claimedTargets = claimResults
      .filter(({ claimed }) => claimed)
      .map(({ target }) => target);
    const skipped = claimResults.length - claimedTargets.length;
    if (skipped > 0) {
      this.logger.warn(
        `[${correlationId}] sales post ${salesPostId}: ${skipped} alvo(s) já reivindicado(s) por outra execução; ignorado(s)`,
      );
    }

    // Preço e disponibilidade (#555), uma consulta por post e só se há alvo para publicar. Falha aberta: não conferido
    // devolve `null` e o post sai como sempre.
    const productBlock =
      claimedTargets.length > 0
        ? await this.productCheck.blockReason(salesPost.userId, salesPost.affiliateLinkId)
        : null;

    // Teto de concorrência do fan-out (#71): publica em lotes de tamanho fixo, não num Promise.all sem teto.
    const results: { connectionId: string; result: SocialPublishResult }[] = [];
    for (let i = 0; i < claimedTargets.length; i += DISPATCH_BATCH_SIZE) {
      const batch = claimedTargets.slice(i, i + DISPATCH_BATCH_SIZE);
      const batchResults = await Promise.all(
        batch.map(async ({ connectionId, message, connection }) => {
          try {
            // Desativar não cancela o que já estava agendado: a conta é conferida na hora de enviar (BR-USER-004).
            if (!salesPost.user.isActive) {
              return {
                connectionId,
                result: { success: false, errorMessage: 'Conta desativada' },
              };
            }

            if (!connection.isActive) {
              return {
                connectionId,
                result: { success: false, errorMessage: 'Canal desativado' },
              };
            }

            // Última barreira: qualquer caminho que chegue aqui (composer, campanha, aprovação, agendado) nunca envia
            // por uma plataforma que o plano deixou de incluir. A falha é permanente e nada sai.
            if (enabledPlatforms && !enabledPlatforms.has(connection.platform)) {
              return {
                connectionId,
                result: { success: false, errorMessage: PLATFORM_NOT_IN_PLAN_MESSAGE },
              };
            }

            if (productBlock) {
              return { connectionId, result: { success: false, errorMessage: productBlock } };
            }

            // Texto final do alvo, montado aqui para valer em qualquer caminho (campanha, composer, rascunho aprovado,
            // post manual): aviso de afiliado, assinatura do canal e limite de caracteres (BR-PUB-010 e BR-PUB-011).
            // Idempotente: o texto por alvo do composer (#208) já vem composto e passa sem mudança.
            let publication: Awaited<ReturnType<PublicationMessageService['forTarget']>>;
            try {
              publication = await this.publicationMessage.forTarget(
                salesPost.userId,
                { connectionId, platform: connection.platform },
                {
                  text: message ?? salesPost.message,
                  affiliate: Boolean(salesPost.affiliateLinkId),
                  hasImage: Boolean(salesPost.imageUrl),
                },
              );
            } catch {
              // Falha de leitura da assinatura é do nosso lado e passa: nada foi enviado, então vale tentar de novo.
              return {
                connectionId,
                result: {
                  success: false,
                  retryable: true,
                  errorMessage: 'Erro ao montar o texto da publicação',
                },
              };
            }
            if (!publication.fits) {
              return {
                connectionId,
                result: { success: false, errorMessage: TEXT_TOO_LONG_FOR_CHANNEL_MESSAGE },
              };
            }

            const publisher = this.publisherRegistry.resolve(connection.platform);
            const credential = this.credentialCrypto.decrypt(connection.credential);
            const result: SocialPublishResult = await publisher.publish(
              credential,
              { message: publication.text, imageUrl: salesPost.imageUrl ?? undefined },
              {
                userId: salesPost.userId,
                connectionId,
                viaPlatformBot: connection.viaPlatformBot,
              },
            );
            return { connectionId, result };
          } catch {
            // Violação do contrato (publisher lançou) ou credencial ilegível: não dá
            // para saber se o canal recebeu a mensagem, então é permanente (sem retry).
            return {
              connectionId,
              result: { success: false, errorMessage: 'Erro inesperado ao publicar' },
            };
          }
        }),
      );
      results.push(...batchResults);
    }

    // Decisão única de retry, usada no log e no que fica gravado: na última tentativa nada continua agendado, mesmo
    // que o publisher tenha marcado a falha como transitória.
    const willRetry = (result: { success: boolean; retryable?: boolean }): boolean =>
      !result.success && Boolean(result.retryable) && !isLastAttempt;

    // Uma linha por alvo (#74): plataforma, conexão, resultado e se vai retentar. Nada do texto de erro, que pode
    // trazer detalhe do canal; o motivo por alvo continua só no banco.
    const platformByConnection = new Map(
      salesPost.targets.map(({ connectionId, connection }) => [connectionId, connection?.platform]),
    );
    for (const { connectionId, result } of results) {
      const line = `[${correlationId}] alvo ${connectionId} (${platformByConnection.get(connectionId)}): success=${result.success} retryable=${Boolean(result.retryable)} willRetry=${willRetry(result)}`;
      if (result.success) {
        this.logger.log(line);
      } else {
        this.logger.warn(line);
      }
    }

    if (results.length > 0) {
      await this.prisma.$transaction(
        results.map(({ connectionId, result }) => {
          const keepScheduled = willRetry(result);
          return this.prisma.salesPostTarget.updateMany({
            where: { salesPostId, connectionId },
            data: {
              // Envio assistido (#176): `success` com `assisted` não é envio. Fica ASSISTED, sem `sentAt`, até o dono
              // confirmar. O `dispatch` só traduz o resultado, sem saber qual plataforma o produziu.
              status: result.success
                ? result.assisted
                  ? 'ASSISTED'
                  : 'SENT'
                : keepScheduled
                  ? 'SCHEDULED'
                  : 'FAILED',
              sentAt: result.success && !result.assisted ? new Date() : null,
              errorMessage: result.errorMessage,
              // Solta o claim junto com o resultado, na mesma transação (#67).
              claimedAt: null,
            },
          });
        }),
      );
    }

    const allTargets = await this.prisma.salesPostTarget.findMany({
      where: { salesPostId },
      select: { status: true },
    });
    const nextStatus = aggregatePostStatus(allTargets.map((target) => target.status));

    if (nextStatus !== null) {
      // `every` sobre lista vazia é `true`: sem nenhum alvo (ex.: canal removido entre agendar e despachar) nada foi
      // enviado, então nunca pode virar SENT (#70).
      if (allTargets.length === 0) {
        this.logger.warn(
          `[${correlationId}] sales post ${salesPostId} não tem nenhum alvo; fechando como FAILED`,
        );
      }

      assertValidSalesPostTransition(salesPost.status, nextStatus);

      if (nextStatus === 'ASSISTED') {
        // Compare-and-set (#176): uma confirmação do dono pode ter fechado o post entre a leitura dos destinos e esta
        // escrita; com o post já fora de SCHEDULED este update não faz nada e não o reabre.
        await this.prisma.salesPost.updateMany({
          where: { id: salesPostId, status: 'SCHEDULED' },
          data: { status: 'ASSISTED' },
        });
      } else {
        await this.prisma.salesPost.update({
          where: { id: salesPostId },
          data: { status: nextStatus },
        });
      }

      this.logger.log(`[${correlationId}] sales post ${salesPostId} finalizado: ${nextStatus}`);
    }

    if (results.some(({ result }) => !result.success && result.retryable)) {
      throw new RetryableDispatchError(
        `Falha transitória ao publicar o sales post ${salesPostId}` +
          (isLastAttempt ? ' (tentativas esgotadas)' : ', nova tentativa agendada'),
      );
    }
  }
}
