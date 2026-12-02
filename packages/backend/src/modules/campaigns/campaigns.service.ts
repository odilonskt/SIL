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
  renderTemplate,
  templateHasLink,
  templateUsesCoupon,
} from '../content/utils/render-template';
import { PublicationMessageService } from '../content/publication-message.service';
import { buildTemplateFacts } from '../content/utils/template-facts';
import { activeCouponWhere } from '../coupons/coupon-validity';
import { AffiliateLinksService } from '../affiliate-links/affiliate-links.service';
import { PublisherRegistryService } from '../automation/publishers/publisher-registry.service';
import { SocialPublishResult } from '../automation/publishers/social-publisher.interface';
import { lockUserPublishing } from '../automation/publish-guard.service';
import { assertValidSalesPostTransition } from '../automation/sales-post-transitions';
import { CredentialCryptoService } from '../shared/crypto/credential-crypto.service';
import { PlanAccessService } from '../shared/plan-access/plan-access.service';
import { updateOwned } from '../shared/prisma/owned-write';
import { PrismaService } from '../shared/prisma/prisma.service';
import { RedisService } from '../shared/redis/redis.service';
import { CreateCampaignDto, UpdateCampaignDto } from './dto/create-campaign.dto';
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
            priceCheckedAt: true,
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
  | 'STALE_PRICE';

// shortcut: idade máxima do preço fixa em 72h; vira env ou coluna da campanha quando o dono quiser ajustar (#479).
export const MAX_PRICE_AGE_HOURS = 72;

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
    private readonly affiliateLinksService: AffiliateLinksService,
    private readonly credentialCrypto: CredentialCryptoService,
    private readonly redis: RedisService,
    private readonly publicationMessage: PublicationMessageService,
  ) {}

  async create(userId: string, dto: CreateCampaignDto) {
    await this.assertTemplateOwnership(userId, dto.templateId);
    await this.assertConnectionOwnership(userId, dto.connectionId);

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
        connectionId: dto.connectionId,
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

    await updateOwned(this.prisma.campaign, {
      id,
      userId,
      data: dto,
      notFoundMessage: 'Campanha não encontrada',
    });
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

    await updateOwned(this.prisma.campaign, {
      id,
      userId,
      data: { status: 'ACTIVE' },
      notFoundMessage: 'Campanha não encontrada',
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
      ranked = ranked.filter((product) => {
        const couponId = userLink(product)?.couponId;
        return couponId != null && couponById.has(couponId);
      });
      if (ranked.length === 0) return skip('NO_VALID_COUPON');
    }

    // Só link já gerado pelo próprio usuário: nunca inventamos marketplace/tag na hora, nem publicamos sem link.
    const withLink = ranked.flatMap((product) => {
      const link = userLink(product);
      return link ? [{ product, link }] : [];
    });
    if (withLink.length === 0) return skip('NO_LINK');

    // Preço conferido há mais de MAX_PRICE_AGE_HOURS não é publicado sozinho (#479); `priceCheckedAt` nulo é
    // "desconhecido" e passa.
    const oldestOk = Date.now() - MAX_PRICE_AGE_HOURS * 3_600_000;
    const fresh = withLink.filter(
      ({ product }) => !product.priceCheckedAt || product.priceCheckedAt.getTime() >= oldestOk,
    );
    if (fresh.length === 0) return skip('STALE_PRICE');

    const recentlyPosted = await this.recentlyPostedProductIds(
      userId,
      id,
      campaign.repeatCooldownHours,
      fresh.map(({ product }) => product.id),
      jobId,
    );
    const choice = fresh.find(({ product }) => !recentlyPosted.has(product.id));
    if (!choice) return skip('ALL_RECENTLY_POSTED');
    const { product, link: existingLink } = choice;

    // Id gerado aqui (em vez de deixar o Prisma gerar) pra poder embutir
    // `?t=<salesPostTargetId>` na URL rastreada ANTES de criar a linha —
    // sem isso, dois posts/canais do mesmo produto reaproveitariam o mesmo
    // affiliateLinkId e ficariam indistinguíveis na atribuição de cliques.
    const targetId = randomUUID();
    const trackedLink = this.affiliateLinksService.shortUrlFor(existingLink.id, targetId);
    const coupon = existingLink.couponId ? (couponById.get(existingLink.couponId) ?? null) : null;

    const renderedMessage = renderTemplate(
      campaign.template.body,
      buildTemplateFacts(product, {
        link: trackedLink,
        marketplace: existingLink.marketplace,
        coupon,
      }),
    );

    const isSemiAutomatic = campaign.approvalMode === 'SEMI_AUTOMATIC';
    const initialStatus = isSemiAutomatic ? 'DRAFT' : 'SCHEDULED';

    // A credencial não vem no detalhe da campanha: é lida por consulta escopada pelo dono, ANTES de gravar o
    // post. Sem conexão do usuário (por exemplo, trocada de dono) é 404 sem deixar post nem alvo para trás;
    // lida depois de reservar o slot, a falha deixaria o post preso em SCHEDULED. `null` = SEMI_AUTOMATIC,
    // que só gera o rascunho e nunca lê a credencial.
    const publishTarget = isSemiAutomatic
      ? null
      : await this.getOwnedConnectionForPublish(userId, campaign.connectionId);

    // Texto final já na criação (rascunho inclusive): corpo + aviso de afiliado + assinatura do canal, dentro do
    // limite (BR-PUB-010 e BR-PUB-011). O que o usuário aprova é o que sai; o envio reaplica a mesma função, sem mudar.
    const platform =
      publishTarget?.platform ?? (await this.getOwnedPlatform(userId, campaign.connectionId));
    const publication = await this.publicationMessage.forTarget(
      userId,
      { connectionId: campaign.connectionId, platform },
      { text: renderedMessage, affiliate: existingLink != null, hasImage: false },
    );
    if (!publication.fits) {
      throw new BadRequestException(
        'O link, o aviso de afiliado e a assinatura do canal não cabem no limite de caracteres do canal',
      );
    }
    const message = publication.text;

    // Reserva o slot de idempotência ANTES de publicar: se esse (campanha,
    // job) já tiver um post (retry do BullMQ depois de sucesso parcial),
    // devolve o post existente em vez de publicar de novo.
    let salesPost: { id: string; message: string; status: string };
    try {
      salesPost = await this.prisma.$transaction(async (tx) => {
        // Rascunho (SEMI_AUTOMATIC) não consome cota. O resto conta sob a trava por usuário, na mesma transação da
        // criação (#63). Retry do mesmo job com o post já gravado: ele já contou; o create bate no P2002 e cai no
        // dedupe abaixo.
        if (initialStatus !== 'DRAFT') {
          await lockUserPublishing(tx, userId);
          const alreadyCreated =
            jobId && (await tx.salesPost.count({ where: { campaignId: id, jobId, userId } })) > 0;
          if (!alreadyCreated) {
            await this.planAccess.assertCanPublish(userId, tx);
          }
        }
        return tx.salesPost.create({
          data: {
            userId,
            message,
            status: initialStatus,
            campaignId: id,
            jobId: jobId ?? null,
            affiliateLinkId: existingLink?.id,
            targets: {
              create: [
                { id: targetId, connectionId: campaign.connectionId, status: initialStatus },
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
          // A tentativa anterior morreu entre criar o post e publicar: retoma com a
          // mensagem já gravada (não renderiza de novo). Qualquer outro estado já
          // foi decidido e é só devolvido.
          if (existing.status === 'SCHEDULED' && publishTarget) {
            const updatedPost = await this.publishAndClose(
              userId,
              id,
              existing,
              existing.message,
              publishTarget,
              jobId != null,
            );
            return {
              outcome: 'POSTED' as const,
              salesPost: updatedPost,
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

    // Modo SEMI_AUTOMATIC (sem alvo de publicação): gera o rascunho e para aí — só publica quando o
    // usuário aprovar explicitamente via SalesPostsService.approve().
    if (!publishTarget) {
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
      };
    }

    const updatedPost = await this.publishAndClose(
      userId,
      id,
      salesPost,
      message,
      publishTarget,
      jobId != null,
    );

    return {
      outcome: 'POSTED' as const,
      salesPost: updatedPost,
      product: { id: product.id, name: product.name },
    };
  }

  /** Conexão do dono com a credencial cifrada, só para publicar. 404 se não for dele (ou não existir). */
  private async getOwnedConnectionForPublish(userId: string, connectionId: string) {
    const connection = await this.prisma.socialConnection.findFirst({
      where: { id: connectionId, userId },
      select: { id: true, platform: true, credential: true },
    });
    if (!connection) {
      throw new NotFoundException('Conexão não encontrada');
    }
    return connection;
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
   * Publica e fecha post + alvo como SENT/FAILED. `resolve`, `decrypt` e
   * `publish` são protegidos: um erro vira FAILED em vez de deixar o post
   * preso em SCHEDULED (sem retry: não dá pra saber se o canal recebeu).
   * A conexão (com a credencial) chega já lida e escopada pelo dono: ver `getOwnedConnectionForPublish`.
   */
  private async publishAndClose(
    userId: string,
    campaignId: string,
    salesPost: { id: string; status: string },
    message: string,
    connection: { id: string; platform: SocialPlatform; credential: string },
    scheduled: boolean,
  ) {
    let result: SocialPublishResult;
    try {
      const publisher = this.publisherRegistry.resolve(connection.platform);
      const credential = this.credentialCrypto.decrypt(connection.credential);
      // O contexto é exigido pela Z-API (limites por usuário e por conexão); os demais publishers o ignoram.
      result = await publisher.publish(
        credential,
        { message },
        { userId, connectionId: connection.id },
      );
    } catch {
      result = { success: false, errorMessage: 'Erro inesperado ao publicar' };
    }
    // Envio assistido (#176): `success` com `assisted` não é envio. Post e alvo ficam ASSISTED, sem `sentAt`, até o
    // dono confirmar (`confirm-sent`); campanha automática nunca marca SENT por conta própria num canal assistido.
    const nextStatus: SalesPostStatus = result.success
      ? result.assisted
        ? 'ASSISTED'
        : 'SENT'
      : 'FAILED';
    assertValidSalesPostTransition(salesPost.status as SalesPostStatus, nextStatus);

    const [updatedPost] = await this.prisma.$transaction([
      this.prisma.salesPost.update({
        where: { id: salesPost.id },
        data: { status: nextStatus },
        select: { id: true, message: true, status: true },
      }),
      this.prisma.salesPostTarget.updateMany({
        where: { salesPostId: salesPost.id },
        data: {
          status: nextStatus,
          sentAt: result.success && !result.assisted ? new Date() : null,
          errorMessage: result.errorMessage,
        },
      }),
    ]);

    await this.prisma.auditLog.create({
      data: {
        action: result.success ? 'AUTOMATION_STARTED' : 'AUTOMATION_FAILED',
        entity: 'Campaign',
        entityId: campaignId,
        userId,
      },
    });

    if (nextStatus === 'FAILED' && scheduled) {
      await this.pauseOnRepeatedFailure(userId, campaignId);
    }

    return updatedPost;
  }

  /** #69: as últimas N publicações da campanha todas FAILED = o canal não está recebendo; pausa em vez de insistir. */
  private async pauseOnRepeatedFailure(userId: string, campaignId: string) {
    const recent = await this.prisma.salesPost.findMany({
      where: { campaignId, userId },
      orderBy: { createdAt: 'desc' },
      take: MAX_CONSECUTIVE_FAILED_RUNS,
      select: { status: true },
    });
    if (
      recent.length === MAX_CONSECUTIVE_FAILED_RUNS &&
      recent.every((post) => post.status === 'FAILED')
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

    if (!campaign.connection.isActive) {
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

  private async assertConnectionOwnership(userId: string, connectionId: string) {
    const connection = await this.prisma.socialConnection.findFirst({
      where: { id: connectionId, userId },
      select: { id: true },
    });
    if (!connection) {
      throw new NotFoundException('Conexão não encontrada');
    }
  }
}
