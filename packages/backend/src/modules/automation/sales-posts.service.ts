import {
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SalesPostStatus, SocialPlatform } from '../../../generated/prisma/client';
import { PlanAccessService } from '../shared/plan-access/plan-access.service';
import { CredentialCryptoService } from '../shared/crypto/credential-crypto.service';
import { PrismaService } from '../shared/prisma/prisma.service';
import { CreateSalesPostDto } from './dto/create-sales-post.dto';
import { PublisherRegistryService } from './publishers/publisher-registry.service';
import { DEFAULT_POSTS_LIMIT } from './dto/list-sales-posts-query.dto';
import { SocialPublishResult } from './publishers/social-publisher.interface';
import { SalesPostDispatchQueueService } from './queue/sales-post-dispatch-queue.service';
import { RetryableDispatchError } from './retryable-dispatch.error';
import { assertValidSalesPostTransition } from './sales-post-transitions';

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
      connection: { select: { platform: true, label: true } },
    },
  },
} as const;

// Claim por alvo do dispatch (#67): rede de segurança contra worker morto no
// meio do `publish` — um alvo com `claimedAt` mais velho que isso pode ser
// reivindicado de novo (análogo a STATE_TTL_MS do TikTok Shop). Não precisa
// de env: é só uma margem interna, não uma política configurável.
const CLAIM_TTL_MS = 5 * 60 * 1000;

// Teto de concorrência do fan-out (#71): `publish` roda em grupos deste
// tamanho em vez de um `Promise.all` sem teto sobre todos os alvos.
const DISPATCH_BATCH_SIZE = 5;

const ADMIN_LOG_SELECT = {
  id: true,
  status: true,
  sentAt: true,
  errorMessage: true,
  salesPost: { select: { id: true, message: true, createdAt: true } },
  connection: {
    select: {
      id: true,
      platform: true,
      label: true,
      user: { select: { id: true, name: true, email: true } },
    },
  },
} as const;

@Injectable()
export class SalesPostsService {
  private readonly logger = new Logger(SalesPostsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly planAccess: PlanAccessService,
    private readonly publisherRegistry: PublisherRegistryService,
    private readonly credentialCrypto: CredentialCryptoService,
    private readonly dispatchQueue: SalesPostDispatchQueueService,
    private readonly config: ConfigService,
  ) {}

  async create(userId: string, dto: CreateSalesPostDto) {
    await this.planAccess.assertUserActive(userId);

    // Quota + cadência + criação serializadas por usuário (#63): N requisições
    // paralelas não passam do limite do plano. A fila só é tocada depois do commit.
    const salesPost = await this.planAccess.withUserQuotaLock(userId, async (tx) => {
      await this.planAccess.assertCanPublish(userId, tx);
      // Intervalo mínimo por canal (#68), independente da cota mensal acima:
      // nunca publica de novo no MESMO canal antes desse intervalo, mesmo que a
      // cota mensal ainda tenha folga.
      const minChannelIntervalSeconds = this.config.get<number>(
        'SALES_POST_MIN_CHANNEL_INTERVAL_SECONDS',
        60,
      );
      await this.planAccess.assertPublishCadence(
        userId,
        dto.connectionIds,
        minChannelIntervalSeconds,
      );

      if (dto.affiliateLinkId) {
        await this.assertAffiliateLinkUsable(userId, dto.affiliateLinkId);
      }

      const connections = await this.prisma.socialConnection.findMany({
        where: { id: { in: dto.connectionIds }, userId, isActive: true },
        select: { id: true },
      });

      if (connections.length !== dto.connectionIds.length) {
        throw new NotFoundException('Uma ou mais conexões selecionadas não foram encontradas');
      }

      return tx.salesPost.create({
        data: {
          userId,
          message: dto.message,
          imageUrl: dto.imageUrl,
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

    await this.enqueueOrFail(userId, salesPost.id);

    return this.findOne(userId, salesPost.id);
  }

  /**
   * Enfileira o dispatch; se o Redis falhar o post já está SCHEDULED no banco
   * sem job (#60). Em vez de deixá-lo órfão, fecha post e alvos como FAILED e
   * devolve 503 claro: o usuário pode tentar de novo, e nada fica "agendado"
   * sem que nada vá enviá-lo.
   */
  private async enqueueOrFail(userId: string, salesPostId: string) {
    try {
      await this.dispatchQueue.enqueue(salesPostId);
    } catch (error) {
      this.logger.error(
        `falha ao enfileirar sales post ${salesPostId}: ${error instanceof Error ? error.name : 'erro'}`,
      );
      await this.prisma.salesPost.updateMany({
        where: { id: salesPostId, userId, status: 'SCHEDULED' },
        data: { status: 'FAILED' },
      });
      await this.prisma.salesPostTarget.updateMany({
        where: { salesPostId, status: 'SCHEDULED' },
        data: { status: 'FAILED', errorMessage: 'Não foi possível enfileirar o envio' },
      });
      throw new ServiceUnavailableException(
        'Não foi possível enfileirar o envio agora. Tente novamente em instantes.',
      );
    }
  }

  findAll(userId: string, status?: SalesPostStatus, limit = DEFAULT_POSTS_LIMIT) {
    return this.prisma.salesPost.findMany({
      where: { userId, ...(status ? { status } : {}) },
      select: POST_SUMMARY_SELECT,
      orderBy: { createdAt: 'desc' },
      take: Math.min(Math.max(1, limit), DEFAULT_POSTS_LIMIT),
    });
  }

  /**
   * Visão de admin: log de publicações de todos os bots/canais da
   * plataforma, de todos os usuários — sucesso/falha por plataforma,
   * pra análise/auditoria cross-user (não fica restrito a um dono só).
   */
  findAllLogsForAdmin(platform?: SocialPlatform, status?: SalesPostStatus) {
    return this.prisma.salesPostTarget.findMany({
      where: {
        ...(platform ? { connection: { platform } } : {}),
        ...(status ? { status } : {}),
      },
      select: ADMIN_LOG_SELECT,
      orderBy: { id: 'desc' },
      take: 200,
    });
  }

  async findOne(userId: string, id: string) {
    const salesPost = await this.prisma.salesPost.findFirst({
      where: { id, userId },
      select: POST_SUMMARY_SELECT,
    });

    if (!salesPost) {
      throw new NotFoundException('Post não encontrado');
    }

    return salesPost;
  }

  async approve(userId: string, id: string) {
    await this.planAccess.assertUserActive(userId);
    const salesPost = await this.getOwnedDraft(userId, id);

    // Reverifica no momento da aprovação (não só na criação do rascunho):
    // um canal pode ter sido desconectado/desativado nesse meio-tempo.
    const usableConnections = await this.prisma.socialConnection.findMany({
      where: {
        id: { in: salesPost.targets.map((target) => target.connectionId) },
        userId,
        isActive: true,
      },
      select: { id: true },
    });

    if (usableConnections.length !== salesPost.targets.length) {
      throw new ForbiddenException(
        'Uma ou mais conexões deste post foram desativadas ou não pertencem mais a você',
      );
    }

    assertValidSalesPostTransition(salesPost.status, 'SCHEDULED');

    // Claim atômico (#67): o where inclui status: 'DRAFT', então duas
    // aprovações concorrentes do mesmo post (as duas leram DRAFT em
    // getOwnedDraft antes de qualquer escrita) só deixam uma delas gravar —
    // count !== 1 significa que outra chamada (approve ou reject) já mudou o
    // status, não que o post "sumiu".
    const [{ count }] = await this.prisma.$transaction([
      this.prisma.salesPost.updateMany({
        where: { id, userId, status: 'DRAFT' },
        data: { status: 'SCHEDULED' },
      }),
      this.prisma.salesPostTarget.updateMany({
        where: { salesPostId: id },
        data: { status: 'SCHEDULED' },
      }),
    ]);

    if (count !== 1) {
      throw new ConflictException('Este post já não está mais em rascunho');
    }

    await this.prisma.auditLog.create({
      data: { action: 'SALES_POST_APPROVED', entity: 'SalesPost', entityId: id, userId },
    });

    await this.enqueueOrFail(userId, id);

    return this.findOne(userId, id);
  }

  async reject(userId: string, id: string) {
    const salesPost = await this.getOwnedDraft(userId, id);
    assertValidSalesPostTransition(salesPost.status, 'CANCELED');

    // Claim atômico (#67): mesmo raciocínio de approve — where com
    // status: 'DRAFT', count !== 1 vira conflito (perdeu a corrida), nunca
    // 404 (o post existe e é do usuário, só não está mais em DRAFT).
    const [{ count }] = await this.prisma.$transaction([
      this.prisma.salesPost.updateMany({
        where: { id, userId, status: 'DRAFT' },
        data: { status: 'CANCELED' },
      }),
      this.prisma.salesPostTarget.updateMany({
        where: { salesPostId: id },
        data: { status: 'CANCELED' },
      }),
    ]);

    if (count !== 1) {
      throw new ConflictException('Este post já não está mais em rascunho');
    }

    await this.prisma.auditLog.create({
      data: { action: 'SALES_POST_REJECTED', entity: 'SalesPost', entityId: id, userId },
    });

    return this.findOne(userId, id);
  }

  private async getOwnedDraft(userId: string, id: string) {
    const salesPost = await this.prisma.salesPost.findFirst({
      where: { id, userId },
      select: {
        id: true,
        message: true,
        imageUrl: true,
        status: true,
        targets: { select: { connectionId: true } },
      },
    });

    if (!salesPost) {
      throw new NotFoundException('Post não encontrado');
    }
    if (salesPost.status !== 'DRAFT') {
      throw new NotFoundException('Este post já foi aprovado, rejeitado ou enviado');
    }

    return salesPost;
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
        user: { select: { name: true } },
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
        status: true,
        message: true,
        imageUrl: true,
        targets: {
          where: { status: 'SCHEDULED' },
          select: {
            id: true,
            connectionId: true,
            connection: {
              select: { platform: true, credential: true, isActive: true },
            },
          },
        },
      },
    });

    if (!salesPost) {
      this.logger.warn(`[${correlationId}] sales post ${salesPostId} não existe mais`);
      return;
    }

    // Nunca toca alvo fora de SCHEDULED (#67): post ainda DRAFT, ou já
    // CANCELED/SENT/FAILED de uma execução anterior. O filtro `status:
    // 'SCHEDULED'` dos alvos já tornaria isso um no-op na prática, mas o
    // retorno explícito documenta a garantia em vez de depender só do efeito
    // colateral do filtro.
    if (salesPost.status !== 'SCHEDULED') {
      this.logger.log(
        `[${correlationId}] sales post ${salesPostId} não está SCHEDULED (${salesPost.status}) — dispatch ignorado`,
      );
      return;
    }

    // Claim atômico por alvo (#67): reivindica cada alvo com um compare-and-set
    // condicionado a status SCHEDULED e claimedAt nulo/expirado antes de
    // chamar `publish`. Dois `dispatch` concorrentes do mesmo post (dois
    // workers, ou dois jobs que escaparam da dedupe do `enqueue`) nunca
    // chamam `publish` duas vezes no mesmo alvo: quem perde o claim
    // (`count !== 1`) simplesmente pula o alvo — a outra execução é dona dele.
    const claimedAt = new Date();
    const claimTtlCutoff = new Date(claimedAt.getTime() - CLAIM_TTL_MS);
    const claimResults = await Promise.all(
      salesPost.targets.map(async (target) => {
        const { count } = await this.prisma.salesPostTarget.updateMany({
          where: {
            id: target.id,
            status: 'SCHEDULED',
            OR: [{ claimedAt: null }, { claimedAt: { lt: claimTtlCutoff } }],
          },
          data: { claimedAt },
        });
        return { target, claimed: count === 1 };
      }),
    );
    const claimedTargets = claimResults
      .filter(({ claimed }) => claimed)
      .map(({ target }) => target);

    // Teto de concorrência do fan-out (#71): publica em lotes de tamanho fixo
    // em vez de um Promise.all sem teto sobre todos os alvos reivindicados.
    const results: { connectionId: string; result: SocialPublishResult }[] = [];
    for (let i = 0; i < claimedTargets.length; i += DISPATCH_BATCH_SIZE) {
      const batch = claimedTargets.slice(i, i + DISPATCH_BATCH_SIZE);
      const batchResults = await Promise.all(
        batch.map(async ({ connectionId, connection }) => {
          let result: SocialPublishResult;
          try {
            if (!connection.isActive) {
              result = { success: false, errorMessage: 'Canal desativado' };
            } else {
              const publisher = this.publisherRegistry.resolve(connection.platform);
              const credential = this.credentialCrypto.decrypt(connection.credential);
              result = await publisher.publish(credential, {
                message: salesPost.message,
                imageUrl: salesPost.imageUrl ?? undefined,
              });
            }
          } catch {
            // Violação do contrato (publisher lançou) ou credencial ilegível: não dá
            // para saber se o canal recebeu a mensagem, então é permanente (sem retry).
            result = { success: false, errorMessage: 'Erro inesperado ao publicar' };
          }

          // Log por alvo (#74): uma linha por alvo processado, não só o
          // fechamento final do post — nunca o errorMessage (pode vir de um
          // publisher de terceiro com detalhe sensível).
          this.logger.log(
            `[${correlationId}] alvo ${connectionId} (${connection.platform}): ` +
              `success=${result.success} retryable=${!!result.retryable}`,
          );

          return { connectionId, result };
        }),
      );
      results.push(...batchResults);
    }

    if (results.length > 0) {
      await this.prisma.$transaction(
        results.map(({ connectionId, result }) => {
          const keepScheduled = !result.success && result.retryable && !isLastAttempt;
          return this.prisma.salesPostTarget.updateMany({
            where: { salesPostId, connectionId },
            data: {
              status: result.success ? 'SENT' : keepScheduled ? 'SCHEDULED' : 'FAILED',
              sentAt: result.success ? new Date() : null,
              errorMessage: result.errorMessage,
              // Libera o claim na mesma transação que grava o resultado: o
              // claim dura só o tempo do `publish` mais esta escrita, não até
              // o próximo retry.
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
    const hasPending = allTargets.some((target) => target.status === 'SCHEDULED');

    if (!hasPending) {
      const allSent = allTargets.every((target) => target.status === 'SENT');
      const nextStatus: SalesPostStatus = allSent ? 'SENT' : 'FAILED';

      assertValidSalesPostTransition(salesPost.status, nextStatus);

      await this.prisma.salesPost.update({
        where: { id: salesPostId },
        data: { status: nextStatus },
      });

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
