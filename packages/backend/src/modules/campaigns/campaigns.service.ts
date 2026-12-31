import { randomUUID } from 'crypto';
import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, SalesPostStatus, SocialPlatform } from '../../../generated/prisma/client';
import {
  placeholdersIn,
  renderTemplate,
  templateHasLink,
  templateUsesCoupon,
} from '../content/utils/render-template';
import { PublicationMessageService } from '../content/publication-message.service';
import { buildTemplateFacts } from '../content/utils/template-facts';
import { activeCouponWhere } from '../coupons/coupon-validity';
import { PublisherRegistryService } from '../automation/publishers/publisher-registry.service';
import { SocialPublishResult } from '../automation/publishers/social-publisher.interface';
import { lockUserPublishing, PublishGuardService } from '../automation/publish-guard.service';
import {
  aggregatePostStatus,
  assertValidSalesPostTransition,
} from '../automation/sales-post-transitions';
import { CredentialCryptoService } from '../shared/crypto/credential-crypto.service';
import {
  PlanAccessService,
  PLATFORM_NOT_IN_PLAN_MESSAGE,
} from '../shared/plan-access/plan-access.service';
import { updateOwned } from '../shared/prisma/owned-write';
import { PrismaService } from '../shared/prisma/prisma.service';
import { RedisService } from '../shared/redis/redis.service';
import {
  CreateCampaignDto,
  MAX_CAMPAIGN_CHANNELS,
  UpdateCampaignDto,
} from './dto/create-campaign.dto';
import { CampaignQueueService } from './queue/campaign-queue.service';
import { discountPercent, scoreOffer } from './utils/score-offer';
import { MAX_LIST_ITEMS } from '../shared/pagination/max-list-items';

// Links de afiliado que a API devolve: sem `input` (o texto digitado) e sem `userId`.
const PUBLIC_LINK_SELECT = { id: true, marketplace: true, generatedUrl: true } as const;

// Detalhe da campanha por allowlist (`select`), nunca `connection: true` (traria a credencial cifrada) nem o
// produto inteiro (traria `suggestedByUserId`). A tabela de links é de todos os usuários: sem
// `where: { userId }`, um produto popular traria o link e a tag de afiliado dos concorrentes.
function campaignInclude<L extends Prisma.AffiliateLinkSelect>(userId: string, linkSelect: L) {
  return {
    template: true,
    connection: { select: { id: true, platform: true, label: true, isActive: true } },
    channels: {
      select: {
        connection: { select: { id: true, platform: true, label: true, isActive: true } },
      },
    },
    products: {
      select: {
        productId: true,
        product: {
          select: {
            id: true,
            name: true,
            description: true,
            price: true,
            originalPrice: true,
            imageUrl: true,
            status: true,
            categoryId: true,
            affiliateLinks: { where: { userId }, select: linkSelect },
          },
        },
      },
    },
  } satisfies Prisma.CampaignInclude;
}

// Resposta da API (create, findAll, findOne, update) e validações de ativação.
const campaignDetailInclude = (userId: string) => campaignInclude(userId, PUBLIC_LINK_SELECT);

// Só o runOnce: precisa também do cupom do link do próprio usuário. Continua sem credencial e fora da resposta.
const campaignRunInclude = (userId: string) =>
  campaignInclude(userId, { ...PUBLIC_LINK_SELECT, userId: true, couponId: true } as const);

function isUniqueConstraintViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code: unknown }).code === 'P2002'
  );
}

/** Por que uma execução não publicou (#125): a etapa do funil de elegibilidade que esvaziou. */
export type CampaignSkipReason =
  | 'NO_PRODUCT_MATCH'
  | 'NO_VALID_COUPON'
  | 'NO_LINK'
  | 'ALL_RECENTLY_POSTED'
  | 'CAMPAIGN_NOT_ACTIVE'
  | 'CHANNELS_AT_CAPACITY';

/** Por que um canal ficou de fora de uma execução (#478): vai no alvo CANCELED e no resultado. */
export type ChannelSkipReason = 'DAILY_CAP_REACHED' | 'CADENCE_TOO_SOON' | 'MESSAGE_TOO_LONG';

const CHANNEL_SKIP_TEXT: Record<ChannelSkipReason, string> = {
  DAILY_CAP_REACHED: 'Teto de posts por dia deste canal atingido; fica para o próximo horário',
  CADENCE_TOO_SOON: 'Intervalo mínimo entre posts deste canal; fica para o próximo horário',
  MESSAGE_TOO_LONG: 'O texto não cabe no limite de caracteres deste canal',
};

/** Execuções agendadas seguidas que terminam em FAILED até a campanha ser pausada sozinha (#69). */
export const MAX_CONSECUTIVE_FAILED_RUNS = 3;

/** Por que o sistema pausou a campanha (#69): vai no AuditLog e no aviso ao dono. */
export type CampaignAutoPauseReason = 'BLOCKED' | 'REPEATED_FAILURE';

@Injectable()
export class CampaignsService {
  private readonly logger = new Logger(CampaignsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly planAccess: PlanAccessService,
    private readonly publisherRegistry: PublisherRegistryService,
    private readonly campaignQueue: CampaignQueueService,
    private readonly credentialCrypto: CredentialCryptoService,
    private readonly redis: RedisService,
    private readonly publicationMessage: PublicationMessageService,
    private readonly publishGuard: PublishGuardService,
  ) {}

  async create(userId: string, dto: CreateCampaignDto) {
    await this.assertTemplateOwnership(userId, dto.templateId);
    const channelIds = await this.resolveChannelIds(userId, dto);

    const products = await this.prisma.product.findMany({
      where: { id: { in: dto.productIds } },
      select: { id: true },
    });
    if (products.length !== dto.productIds.length) {
      throw new NotFoundException('Um ou mais produtos selecionados não foram encontrados');
    }

    return this.prisma.campaign.create({
      data: {
        userId,
        name: dto.name,
        templateId: dto.templateId,
        connectionId: channelIds[0],
        channels: { create: channelIds.map((connectionId) => ({ connectionId })) },
        intervalMinutes: dto.intervalMinutes,
        approvalMode: dto.approvalMode,
        minPrice: dto.minPrice,
        maxPrice: dto.maxPrice,
        minDiscountPercent: dto.minDiscountPercent,
        minRating: dto.minRating,
        repeatCooldownHours: dto.repeatCooldownHours,
        products: {
          create: dto.productIds.map((productId) => ({ productId })),
        },
      },
      include: campaignDetailInclude(userId),
    });
  }

  findAll(userId: string) {
    return this.prisma.campaign.findMany({
      where: { userId },
      include: campaignDetailInclude(userId),
      orderBy: { createdAt: 'desc' },
      take: MAX_LIST_ITEMS,
    });
  }

  findOne(userId: string, id: string) {
    return this.getOwnedWithDetails(userId, id);
  }

  async update(userId: string, id: string, dto: UpdateCampaignDto) {
    const current = await this.getOwnedWithDetails(userId, id);

    const { connectionIds, channelListId, ...fields } = dto;
    const channelIds =
      connectionIds || channelListId
        ? await this.resolveChannelIds(userId, { connectionIds, channelListId })
        : null;

    await updateOwned(this.prisma.campaign, {
      id,
      userId,
      data: channelIds ? { ...fields, connectionId: channelIds[0] } : fields,
      notFoundMessage: 'Campanha não encontrada',
    });
    if (channelIds) {
      await this.prisma.$transaction([
        this.prisma.campaignChannel.deleteMany({ where: { campaignId: id, campaign: { userId } } }),
        this.prisma.campaignChannel.createMany({
          data: channelIds.map((connectionId) => ({ campaignId: id, connectionId })),
        }),
      ]);
    }
    const updated = await this.prisma.campaign.findFirst({
      where: { id, userId },
      include: campaignDetailInclude(userId),
    });

    // Uma campanha ACTIVE já tem um scheduler rodando no BullMQ com o
    // intervalo/modo antigo — sem ressincronizar aqui, editar o intervalo ou
    // trocar pra/de MANUAL de uma campanha ativa não teria efeito nenhum até
    // pausar e reativar manualmente.
    if (current.status === 'ACTIVE') {
      if (updated.approvalMode === 'MANUAL') {
        await this.campaignQueue.removeRepeatable(id);
      } else {
        await this.campaignQueue.upsertRepeatable(id, updated.intervalMinutes);
      }
    }

    return updated;
  }

  async activate(userId: string, id: string) {
    const campaign = await this.getOwnedWithDetails(userId, id);
    await this.assertRunnable(userId, campaign);
    await this.planAccess.assertCanPublish(userId);

    await this.prisma.$transaction(async (tx) => {
      if (campaign.botTemplateId) {
        // BR-CAMP-025: bot já ACTIVE não é cobrado de novo. Decidido pela própria escrita, não pela leitura
        // anterior, que um `pause` concorrente poderia ter envelhecido.
        const held = await tx.campaign.updateMany({
          where: { id, userId, status: 'ACTIVE' },
          data: { status: 'ACTIVE' },
        });
        if (held.count > 0) return;
        // Rascunho só vira ACTIVE se os ACTIVE couberem no teto. Leitura velha aqui nunca passa o teto de ACTIVE.
        await this.planAccess.assertCanActivateBot(
          userId,
          tx,
          campaign.status === 'DRAFT' ? ['ACTIVE'] : undefined,
        );
      }
      await updateOwned(tx.campaign, {
        id,
        userId,
        data: { status: 'ACTIVE' },
        notFoundMessage: 'Campanha não encontrada',
      });
    });
    const updated = await this.prisma.campaign.findFirst({ where: { id, userId } });

    // Modo MANUAL: a campanha fica ACTIVE mas nunca é agendada — só roda
    // quando o usuário chamar run-once explicitamente.
    if (campaign.approvalMode !== 'MANUAL') {
      await this.campaignQueue.upsertRepeatable(id, campaign.intervalMinutes);
    }

    return updated;
  }

  async pause(userId: string, id: string) {
    await this.getOwnedWithDetails(userId, id);

    await updateOwned(this.prisma.campaign, {
      id,
      userId,
      data: { status: 'PAUSED' },
      notFoundMessage: 'Campanha não encontrada',
    });
    const updated = await this.prisma.campaign.findFirst({ where: { id, userId } });

    await this.campaignQueue.removeRepeatable(id);

    return updated;
  }

  findCampaignOwner(campaignId: string) {
    return this.prisma.campaign.findUnique({
      where: { id: campaignId },
      select: { userId: true },
    });
  }

  /**
   * @param jobId Id do job do BullMQ quando chamado pelo worker agendado
   * (undefined pra uma chamada manual via POST /campaigns/:id/run-once).
   * Usado como chave de idempotência: um retry do mesmo job nunca publica a
   * mesma mensagem duas vezes (ver constraint única em SalesPost).
   */
  /**
   * Execução manual: valida na hora (dono, status, template, plano) para o usuário ver o
   * erro, mas a publicação nos canais roda na fila `campaign-runs` (fora da requisição).
   * `attempts: 1`: publicar de novo após falha parcial poderia duplicar posts.
   */
  async requestRunOnce(userId: string, id: string) {
    const campaign = await this.getOwnedWithDetails(userId, id);
    await this.assertCanRun(userId, campaign);
    // Só aviso rápido para o usuário ver o 403 na hora; quem cobra a cota é o runOnce, junto da criação do post (#63).
    await this.planAccess.assertCanPublish(userId);
    const cooldownKey = await this.claimManualRun(id, campaign.intervalMinutes);
    try {
      const jobId = await this.campaignQueue.enqueueRunNow(id);
      return { queued: true, jobId };
    } catch (error) {
      await this.redis.release(cooldownKey);
      throw error;
    }
  }

  /**
   * #68: a execução manual respeita o `intervalMinutes` da campanha, contado do último post dela (manual ou
   * agendado). O post só nasce no worker, então cliques seguidos ainda não teriam post para comparar: a trava no
   * Redis (SET NX com TTL do intervalo) segura a janela desde o clique. Falha aberta se o Redis cair, como o resto
   * de `RedisService`; aí o enfileiramento também falha.
   */
  private async claimManualRun(campaignId: string, intervalMinutes: number): Promise<string> {
    const intervalMs = intervalMinutes * 60_000;
    const last = await this.prisma.salesPost.findFirst({
      where: { campaignId },
      orderBy: { createdAt: 'desc' },
      select: { createdAt: true },
    });
    const key = `campaign:manual-run:${campaignId}`;
    const tooSoon = last != null && Date.now() - last.createdAt.getTime() < intervalMs;
    if (tooSoon || !(await this.redis.claimOnce(key, intervalMinutes * 60))) {
      throw new HttpException(
        {
          statusCode: HttpStatus.TOO_MANY_REQUESTS,
          error: 'Too Many Requests',
          code: 'CADENCE_TOO_SOON',
          message: `Esta campanha já publicou ou foi executada há menos de ${intervalMinutes} minutos.`,
          minIntervalMinutes: intervalMinutes,
          ...(tooSoon && {
            nextAvailableAt: new Date(last.createdAt.getTime() + intervalMs).toISOString(),
          }),
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    return key;
  }

  private async assertCanRun(
    userId: string,
    campaign: Awaited<ReturnType<typeof this.getOwnedWithDetails>>,
  ) {
    if (campaign.status !== 'ACTIVE') {
      throw new ForbiddenException('A campanha precisa estar ACTIVE para poder rodar');
    }
    // Todo SocialPlatform deste produto é canal de venda (design.md D2 da
    // change validar-templates-de-conteudo): template sem {link} nunca pode
    // ser usado pra publicar, nem nesta execução manual nem agendada.
    if (!templateHasLink(campaign.template.body)) {
      throw new BadRequestException(
        'Template sem {link} não pode ser usado em campanha (todo canal é canal de venda)',
      );
    }
    await this.assertRunnable(userId, campaign);
  }

  async runOnce(userId: string, id: string, jobId?: string) {
    const campaign = await this.getOwnedForRun(userId, id);

    // Tick que sobrou na fila depois de a campanha ser pausada (à mão ou por #69): termina sem falhar, senão o
    // BullMQ retentaria um job que nunca vai poder rodar. A execução manual (sem `jobId`) segue recusando com 403.
    if (jobId && campaign.status !== 'ACTIVE') {
      this.logger.warn(`Campanha ${id}: execução pulada (CAMPAIGN_NOT_ACTIVE)`);
      return { outcome: 'SKIPPED' as const, reason: 'CAMPAIGN_NOT_ACTIVE' as const };
    }

    try {
      await this.assertCanRun(userId, campaign);
    } catch (error) {
      // Bloqueio que não passa sozinho (conta desativada, assinatura caída, canal desativado, sem produto
      // aprovado): continuar agendada só gastaria 3 tentativas a cada tick. Pausa, avisa o dono e encerra (#69).
      if (jobId && error instanceof ForbiddenException) {
        await this.autoPause(userId, id, 'BLOCKED', error.message);
        return { outcome: 'PAUSED' as const, reason: 'BLOCKED' as const };
      }
      throw error;
    }

    // Cupons válidos AGORA dos links do usuário (podem ter expirado desde o agendamento).
    const userLink = <T extends { userId: string }>(product: { affiliateLinks: T[] }) =>
      product.affiliateLinks.find((link) => link.userId === userId);
    const couponIds = [
      ...new Set(campaign.products.flatMap((cp) => userLink(cp.product)?.couponId ?? [])),
    ];
    const validCoupons = couponIds.length
      ? await this.prisma.coupon.findMany({
          where: { id: { in: couponIds }, ...activeCouponWhere(new Date()) },
          select: { id: true, code: true, kind: true, value: true, expiresAt: true },
        })
      : [];
    const couponById = new Map(validCoupons.map((c) => [c.id, c]));

    // Nada a publicar não é falha do job (o BullMQ retentaria à toa): a execução termina com o motivo (#125).
    const skip = (reason: CampaignSkipReason) => {
      this.logger.warn(`Campanha ${id}: execução pulada (${reason})`);
      return { outcome: 'SKIPPED' as const, reason };
    };

    // Funil de elegibilidade (#125, design D1): filtros -> cupom -> link do dono -> janela de repetição.
    let ranked = await this.rankOffers(campaign);
    if (ranked.length === 0) return skip('NO_PRODUCT_MATCH');

    // Template com variáveis de cupom: oferta sem cupom válido é pulada (nunca "Cupom : em").
    if (templateUsesCoupon(campaign.template.body)) {
      // Oferta importada sem código não serve a `{cupom}`: a linha inteira sumiria, muitas vezes com o link.
      const needsCode = placeholdersIn(campaign.template.body).includes('cupom');
      ranked = ranked.filter((product) => {
        const coupon = couponById.get(userLink(product)?.couponId ?? '');
        return coupon != null && (!needsCode || coupon.code != null);
      });
      if (ranked.length === 0) return skip('NO_VALID_COUPON');
    }

    // Só link já gerado pelo próprio usuário: nunca inventamos marketplace/tag na hora, nem publicamos sem link.
    const withLink = ranked.flatMap((product) => {
      const link = userLink(product);
      return link ? [{ product, link }] : [];
    });
    if (withLink.length === 0) return skip('NO_LINK');

    const recentlyPosted = await this.recentlyPostedProductIds(
      userId,
      id,
      campaign.repeatCooldownHours,
      withLink.map(({ product }) => product.id),
      jobId,
    );
    const choice = withLink.find(({ product }) => !recentlyPosted.has(product.id));
    if (!choice) return skip('ALL_RECENTLY_POSTED');
    const { product, link: existingLink } = choice;

    const isSemiAutomatic = campaign.approvalMode === 'SEMI_AUTOMATIC';
    const initialStatus = isSemiAutomatic ? 'DRAFT' : 'SCHEDULED';
    const coupon = existingLink.couponId ? (couponById.get(existingLink.couponId) ?? null) : null;

    // Um alvo por canal (#478). O texto final de cada canal (corpo + aviso de afiliado + assinatura, dentro do limite,
    // BR-PUB-010 e BR-PUB-011) já nasce no rascunho: o que o usuário aprova é o que sai. A plataforma vem de consulta
    // escopada pelo dono (404 se a conexão não for dele); a credencial só é lida na hora de enviar.
    const skipped: { connectionId: string; reason: ChannelSkipReason }[] = [];
    const prepared: { targetId: string; connectionId: string; message: string }[] = [];
    for (const channel of this.activeChannels(campaign)) {
      const platform = await this.getOwnedPlatform(userId, channel.id);
      const targetId = randomUUID();
      const renderedMessage = renderTemplate(
        campaign.template.body,
        // O "de" do catálogo é digitado, não conferido (BR-CONT-013).
        buildTemplateFacts(
          { ...product, originalPrice: null },
          {
            link: existingLink.generatedUrl,
            marketplace: existingLink.marketplace,
            coupon,
          },
        ),
      );
      const publication = await this.publicationMessage.forTarget(
        userId,
        { connectionId: channel.id, platform },
        { text: renderedMessage, affiliate: existingLink != null, hasImage: false },
      );
      if (publication.fits) {
        prepared.push({ targetId, connectionId: channel.id, message: publication.text });
      } else {
        skipped.push({ connectionId: channel.id, reason: 'MESSAGE_TOO_LONG' });
      }
    }
    if (prepared.length === 0) {
      throw new BadRequestException(
        'O link, o aviso de afiliado e a assinatura do canal não cabem no limite de caracteres do canal',
      );
    }

    // Reserva o slot de idempotência ANTES de publicar: se esse (campanha, job) já tiver um post (retry do BullMQ
    // depois de sucesso parcial), devolve o post existente em vez de publicar de novo.
    let salesPost: { id: string; message: string; status: string } | null;
    try {
      salesPost = await this.prisma.$transaction(async (tx) => {
        let live = prepared;
        // Rascunho (SEMI_AUTOMATIC) não consome cota nem ocupa canal. O resto conta sob a trava por usuário, na
        // mesma transação da criação (#63). Retry do mesmo job com o post já gravado: ele já contou (e ocupa os
        // próprios canais); o create bate no P2002 e cai no dedupe abaixo.
        if (initialStatus !== 'DRAFT') {
          await lockUserPublishing(tx, userId);
          const alreadyCreated =
            jobId && (await tx.salesPost.count({ where: { campaignId: id, jobId, userId } })) > 0;
          if (!alreadyCreated) {
            await this.planAccess.assertCanPublish(userId, tx);
            // Ritmo por canal (#478), com os limites do plano: o canal que bateu o teto do dia ou o intervalo
            // mínimo fica de fora desta execução (o motivo vai no alvo CANCELED) e os outros seguem (BR-PUB-006).
            const pacing = await this.planAccess.getChannelPacing(userId);
            const blocked = await this.publishGuard.blockedChannels(tx, {
              userId,
              targets: prepared.map((target) => ({ id: target.connectionId, label: '' })),
              when: new Date(),
              maxPostsPerDay: pacing.maxPostsPerDay,
              minIntervalMinutes: pacing.minIntervalMinutes ?? undefined,
            });
            blocked.forEach((reason, connectionId) => skipped.push({ connectionId, reason }));
            live = prepared.filter((target) => !blocked.has(target.connectionId));
            if (live.length === 0) {
              return null;
            }
          }
        }
        return tx.salesPost.create({
          data: {
            userId,
            message: live[0].message,
            status: initialStatus,
            campaignId: id,
            jobId: jobId ?? null,
            affiliateLinkId: existingLink?.id,
            targets: {
              create: [
                ...live.map((target) => ({
                  id: target.targetId,
                  connectionId: target.connectionId,
                  status: initialStatus,
                  message: target.message,
                })),
                ...skipped.map(({ connectionId, reason }) => ({
                  connectionId,
                  status: 'CANCELED' as const,
                  errorMessage: CHANNEL_SKIP_TEXT[reason],
                })),
              ],
            },
          },
          select: { id: true, message: true, status: true },
        });
      });
    } catch (err) {
      if (jobId && isUniqueConstraintViolation(err)) {
        const existing = await this.prisma.salesPost.findFirst({
          where: { campaignId: id, jobId, userId },
          select: { id: true, message: true, status: true },
        });
        if (existing) {
          // A tentativa anterior morreu entre criar o post e publicar: retoma os alvos ainda SCHEDULED com a
          // mensagem já gravada (não renderiza de novo). Qualquer outro estado já foi decidido e é só devolvido.
          if (existing.status === 'SCHEDULED' && !isSemiAutomatic) {
            return {
              outcome: 'POSTED' as const,
              salesPost: await this.publishPending(userId, id, existing, true),
              product: { id: product.id, name: product.name },
            };
          }
          return {
            outcome: 'POSTED' as const,
            salesPost: existing,
            product: { id: product.id, name: product.name },
            deduped: true,
          };
        }
      }
      throw err;
    }

    if (!salesPost) {
      this.logger.warn(
        `Campanha ${id}: nenhum canal liberado (${skipped.map((s) => `${s.connectionId}:${s.reason}`).join(', ')})`,
      );
      return { ...skip('CHANNELS_AT_CAPACITY'), skippedChannels: skipped };
    }

    // Modo SEMI_AUTOMATIC: gera o rascunho e para aí — só publica quando o usuário aprovar explicitamente via
    // SalesPostsService.approve().
    if (isSemiAutomatic) {
      await this.prisma.auditLog.create({
        data: {
          action: 'AUTOMATION_STARTED',
          entity: 'Campaign',
          entityId: id,
          userId,
        },
      });

      return {
        outcome: 'POSTED' as const,
        salesPost,
        product: { id: product.id, name: product.name },
        skippedChannels: skipped,
      };
    }

    const updatedPost = await this.publishPending(userId, id, salesPost, jobId != null);

    return {
      outcome: 'POSTED' as const,
      salesPost: updatedPost,
      product: { id: product.id, name: product.name },
      skippedChannels: skipped,
    };
  }

  /** Só a plataforma da conexão do usuário (rascunho não lê a credencial). */
  private async getOwnedPlatform(userId: string, connectionId: string): Promise<SocialPlatform> {
    const connection = await this.prisma.socialConnection.findFirst({
      where: { id: connectionId, userId },
      select: { platform: true },
    });
    if (!connection) {
      throw new NotFoundException('Conexão não encontrada');
    }
    return connection.platform;
  }

  /**
   * Publica cada alvo ainda SCHEDULED do post e fecha alvo a alvo como SENT/ASSISTED/FAILED (#478): a falha de um
   * canal não derruba os outros (BR-PUB-006). `resolve`, `decrypt` e `publish` são protegidos: um erro vira FAILED
   * em vez de deixar o alvo preso em SCHEDULED (sem retry: não dá pra saber se o canal recebeu). A credencial vem
   * de consulta escopada pelo dono; conexão que sumiu fecha o alvo como FAILED. Por fim o post recebe o status
   * agregado dos alvos.
   */
  private async publishPending(
    userId: string,
    campaignId: string,
    salesPost: { id: string; message: string; status: string },
    scheduled: boolean,
  ) {
    const targets = await this.prisma.salesPostTarget.findMany({
      where: { salesPostId: salesPost.id, status: 'SCHEDULED' },
      select: { id: true, connectionId: true, message: true },
    });
    const connections = await this.prisma.socialConnection.findMany({
      where: {
        id: { in: targets.flatMap((target) => target.connectionId ?? []) },
        userId,
      },
      select: { id: true, platform: true, credential: true, viaPlatformBot: true },
    });
    const byId = new Map(connections.map((connection) => [connection.id, connection]));
    // Mesma barreira do `dispatch` (#307): depois de um downgrade, nada sai por plataforma fora do plano. O teto
    // diário da Z-API não precisa de checagem aqui: o próprio publisher o cobra.
    const enabledPlatforms = await this.planAccess.getEnabledPlatforms(userId);

    let anyFailed = false;
    for (const target of targets) {
      const connection = target.connectionId ? byId.get(target.connectionId) : undefined;
      const result: SocialPublishResult = !connection
        ? { success: false, errorMessage: 'Canal não encontrado' }
        : enabledPlatforms && !enabledPlatforms.has(connection.platform)
          ? { success: false, errorMessage: PLATFORM_NOT_IN_PLAN_MESSAGE }
          : await this.sendToChannel(userId, connection, target.message ?? salesPost.message);
      // Envio assistido (#176): `success` com `assisted` não é envio. O alvo fica ASSISTED, sem `sentAt`, até o dono
      // confirmar (`confirm-sent`); campanha automática nunca marca SENT por conta própria num canal assistido.
      const nextStatus: SalesPostStatus = result.success
        ? result.assisted
          ? 'ASSISTED'
          : 'SENT'
        : 'FAILED';
      assertValidSalesPostTransition('SCHEDULED', nextStatus);
      anyFailed ||= !result.success;
      await this.prisma.salesPostTarget.update({
        where: { id: target.id },
        data: {
          status: nextStatus,
          sentAt: result.success && !result.assisted ? new Date() : null,
          errorMessage: result.errorMessage,
        },
      });
    }

    const all = await this.prisma.salesPostTarget.findMany({
      where: { salesPostId: salesPost.id },
      select: { status: true },
    });
    const nextPostStatus = aggregatePostStatus(all.map((target) => target.status));
    if (nextPostStatus) {
      assertValidSalesPostTransition(salesPost.status as SalesPostStatus, nextPostStatus);
    }
    const updatedPost = nextPostStatus
      ? await this.prisma.salesPost.update({
          where: { id: salesPost.id },
          data: { status: nextPostStatus },
          select: { id: true, message: true, status: true },
        })
      : salesPost;

    await this.prisma.auditLog.create({
      data: {
        action: anyFailed ? 'AUTOMATION_FAILED' : 'AUTOMATION_STARTED',
        entity: 'Campaign',
        entityId: campaignId,
        userId,
      },
    });

    if (anyFailed && scheduled) {
      await this.pauseOnRepeatedFailure(userId, campaignId);
    }

    return updatedPost;
  }

  private async sendToChannel(
    userId: string,
    connection: {
      id: string;
      platform: SocialPlatform;
      credential: string;
      viaPlatformBot: boolean;
    },
    message: string,
  ): Promise<SocialPublishResult> {
    try {
      const publisher = this.publisherRegistry.resolve(connection.platform);
      const credential = this.credentialCrypto.decrypt(connection.credential);
      // O contexto é exigido pela Z-API (limites por usuário e por conexão); os demais publishers o ignoram.
      return await publisher.publish(
        credential,
        { message },
        { userId, connectionId: connection.id, viaPlatformBot: connection.viaPlatformBot },
      );
    } catch {
      return { success: false, errorMessage: 'Erro inesperado ao publicar' };
    }
  }

  /**
   * #69: as últimas N publicações da campanha todas FAILED = o canal não está recebendo; pausa em vez de insistir.
   * Com vários canais (#478), só conta o post em que TODOS os alvos falharam: um canal fora do ar não pausa a
   * campanha que segue publicando nos outros.
   */
  private async pauseOnRepeatedFailure(userId: string, campaignId: string) {
    const recent = await this.prisma.salesPost.findMany({
      where: { campaignId, userId },
      orderBy: { createdAt: 'desc' },
      take: MAX_CONSECUTIVE_FAILED_RUNS,
      select: { status: true, targets: { select: { status: true } } },
    });
    if (
      recent.length === MAX_CONSECUTIVE_FAILED_RUNS &&
      recent.every(
        (post) =>
          post.status === 'FAILED' &&
          post.targets
            .filter((target) => target.status !== 'CANCELED')
            .every((target) => target.status === 'FAILED'),
      )
    ) {
      await this.autoPause(
        userId,
        campaignId,
        'REPEATED_FAILURE',
        `${MAX_CONSECUTIVE_FAILED_RUNS} publicações seguidas falharam`,
      );
    }
  }

  /**
   * Pausa feita pelo sistema (#69): só sai de ACTIVE (idempotente entre execuções concorrentes), remove o
   * agendamento, deixa rastro no AuditLog e avisa o dono. O `detail` não leva credencial nem corpo de terceiro:
   * é a mensagem fixa do bloqueio ou o texto desta classe.
   */
  private async autoPause(
    userId: string,
    campaignId: string,
    reason: CampaignAutoPauseReason,
    detail: string,
  ) {
    const { count } = await this.prisma.campaign.updateMany({
      where: { id: campaignId, userId, status: 'ACTIVE' },
      data: { status: 'PAUSED' },
    });
    await this.campaignQueue.removeRepeatable(campaignId);
    if (count === 0) return;

    this.logger.warn(`Campanha ${campaignId} pausada automaticamente (${reason})`);
    await this.prisma.auditLog.create({
      data: { action: 'CAMPAIGN_AUTO_PAUSED', entity: 'Campaign', entityId: campaignId, userId },
    });
    await this.prisma.notification.create({
      data: {
        userId,
        type: 'CAMPAIGN_AUTO_PAUSED',
        title: 'Campanha pausada',
        message: `Pausamos uma campanha sua: ${detail}. Corrija o problema e ative a campanha de novo.`,
      },
    });
  }

  private async assertRunnable(
    userId: string,
    campaign: Awaited<ReturnType<typeof this.getOwnedWithDetails>>,
  ) {
    await this.planAccess.assertUserActive(userId);

    const hasAutomationAccess = await this.planAccess.hasAutomationAccess(userId);
    if (!hasAutomationAccess) {
      throw new ForbiddenException('O plano atual não permite automações de divulgação');
    }

    // A cota mensal NÃO é checada aqui (#63): o runOnce a cobra na transação da criação do post, depois da escolha
    // da oferta, para que execução pulada ou rascunho não consumam e o retry do mesmo job não seja barrado.

    if (this.activeChannels(campaign).length === 0) {
      throw new ForbiddenException('O canal desta campanha está desativado');
    }

    const hasApprovedProduct = campaign.products.some(
      (campaignProduct) => campaignProduct.product.status === 'APPROVED',
    );
    if (!hasApprovedProduct) {
      throw new ForbiddenException('A campanha não tem nenhum produto aprovado para divulgar');
    }
  }

  /** Produtos aprovados e dentro dos filtros, do maior score ao menor; vazio quando nenhum passa (#125). */
  private async rankOffers(campaign: Awaited<ReturnType<typeof this.getOwnedForRun>>) {
    const priceFiltered = campaign.products
      .map((campaignProduct) => campaignProduct.product)
      .filter((product) => product.status === 'APPROVED')
      .filter((product) => {
        if (campaign.minPrice !== null && (product.price ?? 0) < campaign.minPrice) {
          return false;
        }
        if (campaign.maxPrice !== null && (product.price ?? Infinity) > campaign.maxPrice) {
          return false;
        }
        if (
          campaign.minDiscountPercent !== null &&
          discountPercent({
            price: product.price,
            originalPrice: product.originalPrice,
            avgRating: null,
            reviewCount: 0,
          }) < campaign.minDiscountPercent
        ) {
          return false;
        }
        return true;
      });

    if (priceFiltered.length === 0) {
      return [];
    }

    const ratings = await this.prisma.feedback.groupBy({
      by: ['productId'],
      where: { productId: { in: priceFiltered.map((product) => product.id) } },
      _avg: { rating: true },
      _count: { rating: true },
    });
    const ratingByProduct = new Map(
      ratings.map((entry) => [
        entry.productId,
        { avgRating: entry._avg.rating, reviewCount: entry._count.rating },
      ]),
    );

    const scored: { product: (typeof priceFiltered)[number]; score: number }[] = [];

    for (const product of priceFiltered) {
      const ratingInfo = ratingByProduct.get(product.id);
      const avgRating = ratingInfo?.avgRating ?? null;
      const reviewCount = ratingInfo?.reviewCount ?? 0;

      if (campaign.minRating !== null && (avgRating ?? 0) < campaign.minRating) {
        continue;
      }

      scored.push({
        product,
        score: scoreOffer({
          price: product.price,
          originalPrice: product.originalPrice,
          avgRating,
          reviewCount,
        }),
      });
    }

    scored.sort((a, b) => b.score - a.score);
    return scored.map(({ product }) => product);
  }

  /**
   * Produtos que esta campanha publicou dentro da janela de repetição (#125, design D2). Post FAILED não conta (não
   * chegou ao canal). O post do próprio job fica de fora: no retry do BullMQ ele é retomado pelo dedupe, não pulado.
   */
  private async recentlyPostedProductIds(
    userId: string,
    campaignId: string,
    repeatCooldownHours: number,
    productIds: string[],
    jobId?: string,
  ): Promise<Set<string | null | undefined>> {
    const posts = await this.prisma.salesPost.findMany({
      where: {
        campaignId,
        userId,
        createdAt: { gte: new Date(Date.now() - repeatCooldownHours * 3_600_000) },
        status: { not: 'FAILED' },
        affiliateLink: { productId: { in: productIds } },
        // `jobId: { not }` sozinho também excluiria os posts sem job (NULL <> x é NULL no SQL).
        ...(jobId ? { OR: [{ jobId: null }, { jobId: { not: jobId } }] } : {}),
      },
      select: { affiliateLink: { select: { productId: true } } },
    });
    return new Set(posts.map((post) => post.affiliateLink?.productId));
  }

  private async getOwnedWithDetails(userId: string, id: string) {
    const campaign = await this.prisma.campaign.findFirst({
      where: { id, userId },
      include: campaignDetailInclude(userId),
    });

    if (!campaign) {
      throw new NotFoundException('Campanha não encontrada');
    }

    return campaign;
  }

  private async getOwnedForRun(userId: string, id: string) {
    const campaign = await this.prisma.campaign.findFirst({
      where: { id, userId },
      include: campaignRunInclude(userId),
    });

    if (!campaign) {
      throw new NotFoundException('Campanha não encontrada');
    }

    return campaign;
  }

  private async assertTemplateOwnership(userId: string, templateId: string) {
    const template = await this.prisma.contentTemplate.findFirst({
      where: { id: templateId, userId },
      select: { id: true },
    });
    if (!template) {
      throw new NotFoundException('Template não encontrado');
    }
  }

  /** Canais da campanha; sem linha em CampaignChannel (dado antigo), o canal principal. */
  private channelsOf(campaign: Awaited<ReturnType<typeof this.getOwnedWithDetails>>) {
    return campaign.channels.length > 0
      ? campaign.channels.map((channel) => channel.connection)
      : [campaign.connection];
  }

  private activeChannels(campaign: Awaited<ReturnType<typeof this.getOwnedWithDetails>>) {
    return this.channelsOf(campaign).filter((channel) => channel.isActive);
  }

  /**
   * Ids dos canais pedidos (#478): connectionId, connectionIds e as conexões da lista, sem repetição. Tudo escopado
   * pelo dono: lista ou conexão de outro usuário é 404, nunca o dado. Pelo menos um; no máximo 20.
   */
  private async resolveChannelIds(
    userId: string,
    dto: { connectionId?: string; connectionIds?: string[]; channelListId?: string },
  ): Promise<string[]> {
    const ids = new Set([
      ...(dto.connectionId ? [dto.connectionId] : []),
      ...(dto.connectionIds ?? []),
    ]);
    if (dto.channelListId) {
      const list = await this.prisma.channelList.findFirst({
        where: { id: dto.channelListId, userId },
        select: {
          items: { select: { socialConnectionId: true }, take: MAX_CAMPAIGN_CHANNELS + 1 },
        },
      });
      if (!list) {
        throw new NotFoundException('Lista de canais não encontrada');
      }
      list.items.forEach((item) => ids.add(item.socialConnectionId));
    }
    if (ids.size === 0) {
      throw new BadRequestException('Informe pelo menos um canal para a campanha');
    }
    if (ids.size > MAX_CAMPAIGN_CHANNELS) {
      throw new BadRequestException(
        `Uma campanha publica em no máximo ${MAX_CAMPAIGN_CHANNELS} canais`,
      );
    }
    const owned = await this.prisma.socialConnection.findMany({
      where: { id: { in: [...ids] }, userId },
      select: { id: true },
    });
    if (owned.length !== ids.size) {
      throw new NotFoundException('Conexão não encontrada');
    }
    return [...ids];
  }
}
