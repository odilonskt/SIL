import { createHash, randomUUID } from 'node:crypto';
import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  Marketplace,
  Prisma,
  SalesPostStatus,
  SocialPlatform,
} from '../../../generated/prisma/client';
import { AffiliateLinksService } from '../affiliate-links/affiliate-links.service';
import { SalesPostDispatchQueueService } from '../automation/queue/sales-post-dispatch-queue.service';
import { getChannelCharLimit } from '../content/channel-char-limits';
import { PublicationMessageService } from '../content/publication-message.service';
import { activeCouponWhere } from '../coupons/coupon-validity';
import { ContentTemplatesService } from '../content/content-templates.service';
import { renderTemplate } from '../content/utils/render-template';
import {
  ComposedPublication,
  composePublicationMessage,
} from '../content/utils/publication-message';
import { buildTemplateFacts } from '../content/utils/template-facts';
import { ProductData } from '../marketplace/interfaces/marketplace-provider.interface';
import { MarketplaceProviderRegistry } from '../marketplace/marketplace-provider.registry';
import {
  MarketplaceTagsService,
  missingAffiliateTagMessage,
} from '../marketplace/marketplace-tags.service';
import { PlanAccessService } from '../shared/plan-access/plan-access.service';
import { PrismaService } from '../shared/prisma/prisma.service';
import { ComposeMode, ComposeSalesPostDto } from './dto/compose-sales-post.dto';
import { ProductLookupCache } from './product-lookup-cache';
import { lockUserPublishing, PublishGuardService } from '../automation/publish-guard.service';

const URL_NOT_SUPPORTED =
  'Não reconhecemos essa loja pela URL. Use o endereço da página do produto em uma loja suportada (https).';

const IDEMPOTENCY_KEY_PATTERN = /^[A-Za-z0-9_.:-]{8,128}$/;
const MIN_SCHEDULE_LEAD_MS = 60_000;
const MAX_SCHEDULE_AHEAD_MS = 30 * 24 * 60 * 60 * 1000;

export interface ComposePreview {
  connectionId: string;
  platform: SocialPlatform;
  label: string;
  text: string;
  charCount: number;
  charLimit: number;
  warnings: string[];
}

interface Target {
  id: string;
  platform: SocialPlatform;
  label: string;
}

/** Texto final de um destino, com o id que o SalesPostTarget terá (o `?t=` do link aponta para ele). */
interface TargetText {
  postTargetId: string;
  target: Target;
  /** Texto final do alvo (corpo + aviso + assinatura, no limite do canal) e o limite que valeu para ele. */
  composed: ComposedPublication & { limit: number };
}

export interface SalesPostSummary {
  id: string;
  status: SalesPostStatus;
  message: string;
  imageUrl: string | null;
  scheduledAt: Date | null;
}

export interface ComposeReplay {
  replayed: true;
  salesPost: SalesPostSummary;
  targets: { id: string; connectionId: string; status: SalesPostStatus }[];
}

/**
 * Compose rápido (#207 rascunho, #208 publicar e agendar): da URL ao anúncio pronto. Detecta a loja pelo host,
 * lê preço/imagem só do provider oficial, gera (ou reaproveita) o link de afiliado do próprio usuário e monta o
 * texto POR DESTINO (template + assinatura do canal + `?t=` do alvo).
 *
 * - `draft`: cria um SalesPost DRAFT; nada é publicado, não consome cota.
 * - `publish`/`schedule`: cria o SalesPost direto como SCHEDULED (nunca existe rascunho órfão) e enfileira o
 *   dispatch existente. Sob uma trava por usuário na transação: idempotência, cota, dedupe e cadência são
 *   conferidas e o post é criado, então dois pedidos simultâneos não furam a cota nem o intervalo do canal.
 */
@Injectable()
export class ComposerService {
  private readonly logger = new Logger(ComposerService.name);
  private readonly productCache = new ProductLookupCache();

  constructor(
    private readonly prisma: PrismaService,
    private readonly planAccess: PlanAccessService,
    private readonly registry: MarketplaceProviderRegistry,
    private readonly affiliateLinks: AffiliateLinksService,
    private readonly templates: ContentTemplatesService,
    private readonly publicationMessage: PublicationMessageService,
    private readonly guard: PublishGuardService,
    private readonly dispatchQueue: SalesPostDispatchQueueService,
    private readonly tags: MarketplaceTagsService,
  ) {}

  async compose(userId: string, dto: ComposeSalesPostDto, idempotencyKey?: string) {
    await this.planAccess.assertUserActive(userId);

    const mode: ComposeMode = dto.mode ?? 'draft';
    const publishing = mode !== 'draft';
    const key = publishing ? this.requireIdempotencyKey(idempotencyKey) : undefined;
    const requestHash = this.requestHash(dto, mode);

    // Replay ANTES de qualquer validação de horário ou chamada externa: repetir uma requisição já aceita
    // devolve o mesmo post, mesmo que o `scheduledAt` já esteja perto ou passado.
    if (key) {
      const replay = await this.findReplay(this.prisma, userId, key, requestHash);
      if (replay) {
        return this.reenqueueIfScheduled(replay);
      }
    }
    const scheduledAt = this.resolveSchedule(mode, dto.scheduledAt);

    // Tudo que é barato e do próprio usuário vem ANTES de qualquer chamada externa ou escrita.
    const url = this.parseHttpsUrl(dto.productUrl);
    const marketplace = this.registry.detect(url);
    if (!marketplace) {
      throw new BadRequestException(URL_NOT_SUPPORTED);
    }
    const targets = await this.resolveTargets(userId, dto);
    const template = await this.templates.getOwnedForUse(userId, dto.templateId);

    // Sem tag de afiliado não há link possível: recusa ANTES de gastar a API oficial (credenciais da plataforma).
    if (!(await this.tags.hasTag(userId, marketplace))) {
      throw new BadRequestException(missingAffiliateTagMessage(marketplace));
    }

    const existingLink = await this.findReusableLink(userId, marketplace, url.toString());
    if (publishing) {
      // Falha cedo, sem trava e sem efeito colateral (a checagem que vale roda de novo dentro da transação).
      await this.planAccess.assertCanPublish(userId);
      if (existingLink) {
        await this.assertSlotFree(this.prisma, userId, existingLink.id, targets, dto, scheduledAt);
      }
    }

    // Cada compose lê a API oficial com a credencial do próprio usuário: o teto de links do plano limita isso
    // (mesmo reaproveitando um link existente), no mesmo espírito do #79.
    await this.planAccess.assertCanGenerateAffiliateLink(userId);

    const provider = this.registry.resolve(marketplace);
    const credential = await this.tags.getDecryptedTag(userId, marketplace);
    const product = await this.productCache.get(ProductLookupCache.keyFor(marketplace, url), () =>
      provider.validateProductUrl(url.toString(), credential ?? undefined),
    );

    const link =
      existingLink ??
      (await this.affiliateLinks.create(userId, { marketplace, productUrl: url.toString() }));

    const facts = this.productFacts(product);
    // Cupom do link (só vale um link já existente com cupom, ex.: compartilhado de /coupons), conferido para o
    // horário em que o post sai (BR-COUP-001); com cupom, o texto leva o aviso de afiliado (BR-COUP-007).
    const coupon = await this.findActiveCoupon(existingLink?.couponId, scheduledAt ?? new Date());
    const renderFor = (trackedLink: string) =>
      renderTemplate(
        template.body,
        buildTemplateFacts(facts.product, { link: trackedLink, marketplace, coupon }),
      );
    // A imagem vem antes do texto: o teto dele depende dela (Telegram: foto + legenda aceita só 1024).
    const imageUrl = this.safeImageUrl(product.imageUrl);
    // SalesPost.message é o texto base (link sem ?t=, com o aviso de afiliado, sem limite: não é de um canal só); cada
    // alvo guarda o próprio texto final, montado pela mesma função que o envio reaplica (BR-PUB-010 e BR-PUB-011).
    const baseText = composePublicationMessage({
      text: renderFor(this.affiliateLinks.shortUrlFor(link.id)),
      affiliate: true,
      limit: Number.POSITIVE_INFINITY,
    }).text;
    const items = await Promise.all(
      targets.map(async (target): Promise<TargetText> => {
        const postTargetId = randomUUID();
        const composed = await this.publicationMessage.forTarget(
          userId,
          { connectionId: target.id, platform: target.platform },
          {
            text: renderFor(this.affiliateLinks.shortUrlFor(link.id, postTargetId)),
            affiliate: true,
            hasImage: imageUrl !== undefined,
          },
        );
        return { postTargetId, target, composed };
      }),
    );
    const previews = items.map((item) => this.previewFor(item, imageUrl !== undefined));
    if (publishing) {
      this.assertWithinCharLimits(previews);
    }

    const status = publishing ? ('SCHEDULED' as const) : ('DRAFT' as const);
    const createData = (): Prisma.SalesPostUncheckedCreateInput => ({
      userId,
      affiliateLinkId: link.id,
      message: baseText,
      imageUrl,
      status,
      scheduledAt: publishing ? scheduledAt : undefined,
      idempotencyKey: key,
      idempotencyHash: key ? requestHash : undefined,
      targets: {
        create: items.map((item) => ({
          id: item.postTargetId,
          connectionId: item.target.id,
          status,
          message: item.composed.text,
        })),
      },
    });
    const select = {
      id: true,
      status: true,
      message: true,
      imageUrl: true,
      scheduledAt: true,
    } as const;

    let salesPost: SalesPostSummary;
    if (!publishing) {
      salesPost = await this.prisma.salesPost.create({ data: createData(), select });
    } else {
      const created = await this.prisma.$transaction(async (tx) => {
        await lockUserPublishing(tx, userId);
        const replay = await this.findReplay(tx, userId, key as string, requestHash);
        if (replay) {
          return replay;
        }
        await this.planAccess.assertCanPublish(userId, tx);
        await this.assertSlotFree(tx, userId, link.id, targets, dto, scheduledAt);
        return tx.salesPost.create({ data: createData(), select });
      });
      if ('replayed' in created) {
        return this.reenqueueIfScheduled(created);
      }
      salesPost = created;
      await this.enqueueOrCleanUp(userId, salesPost.id, scheduledAt);
    }

    if (!publishing) {
      await this.prisma.auditLog.create({
        data: {
          action: 'COMPOSE_DRAFT_CREATED',
          entity: 'SalesPost',
          entityId: salesPost.id,
          userId,
        },
      });
    }

    return {
      replayed: false as const,
      salesPost,
      affiliateLink: {
        id: link.id,
        marketplace,
        shortUrl: this.affiliateLinks.shortUrlFor(link.id),
      },
      product: {
        title: product.title,
        price: facts.product.price,
        originalPrice: facts.product.originalPrice,
        imageUrl,
        source: 'official-api' as const,
      },
      warnings: facts.warnings,
      previews,
    };
  }

  /** Publicar/agendar sem chave de idempotência é recusado: sem ela um clique duplo publicaria duas vezes. */
  private requireIdempotencyKey(key: string | undefined): string {
    if (!key || !IDEMPOTENCY_KEY_PATTERN.test(key)) {
      throw new BadRequestException(
        'Informe o header Idempotency-Key (8 a 128 caracteres: letras, números, _ . : -) para publicar ou agendar',
      );
    }
    return key;
  }

  /** `scheduledAt` só existe (e é obrigatório) em `schedule`, entre agora + 1 minuto e agora + 30 dias. */
  private resolveSchedule(mode: ComposeMode, raw: string | undefined): Date | undefined {
    if (mode !== 'schedule') {
      if (raw !== undefined) {
        throw new BadRequestException('scheduledAt só vale com mode: schedule');
      }
      return undefined;
    }
    if (raw === undefined) {
      throw new BadRequestException('Informe scheduledAt para agendar');
    }
    const at = new Date(raw);
    const ahead = at.getTime() - Date.now();
    if (Number.isNaN(ahead) || ahead < MIN_SCHEDULE_LEAD_MS || ahead > MAX_SCHEDULE_AHEAD_MS) {
      throw new BadRequestException(
        'scheduledAt deve estar entre 1 minuto e 30 dias a partir de agora',
      );
    }
    return at;
  }

  /** Hash estável do que define a requisição (sem `confirmDuplicate`, que só destrava um 409 sem criar nada). */
  private requestHash(dto: ComposeSalesPostDto, mode: ComposeMode): string {
    const scheduled = dto.scheduledAt ? new Date(dto.scheduledAt).getTime() : null;
    const canonical = JSON.stringify({
      url: dto.productUrl.trim(),
      template: dto.templateId,
      mode,
      scheduledAt: scheduled !== null && !Number.isNaN(scheduled) ? scheduled : null,
      list: dto.channelListId ?? null,
      targets: dto.targetIds ? [...new Set(dto.targetIds)].sort() : null,
    });
    return createHash('sha256').update(canonical).digest('hex');
  }

  /** Post já criado com esta chave (escopado por usuário): mesmo corpo = replay; corpo diferente = 422. */
  private async findReplay(
    db: Pick<PrismaService, 'salesPost'>,
    userId: string,
    key: string,
    requestHash: string,
  ): Promise<ComposeReplay | null> {
    const existing = await db.salesPost.findFirst({
      where: { userId, idempotencyKey: key },
      select: {
        id: true,
        status: true,
        message: true,
        imageUrl: true,
        scheduledAt: true,
        idempotencyHash: true,
        targets: { select: { id: true, connectionId: true, status: true } },
      },
    });
    if (!existing) {
      return null;
    }
    if (existing.idempotencyHash !== requestHash) {
      throw new UnprocessableEntityException(
        'Esta Idempotency-Key já foi usada com outra requisição. Use uma chave nova.',
      );
    }
    const { targets, idempotencyHash: _hash, ...salesPost } = existing;
    return { replayed: true, salesPost, targets };
  }

  /** Dedupe (a menos que `confirmDuplicate`) e depois cadência, para o horário pedido. */
  private async assertSlotFree(
    db: Pick<PrismaService, 'salesPostTarget'>,
    userId: string,
    affiliateLinkId: string,
    targets: Target[],
    dto: ComposeSalesPostDto,
    scheduledAt: Date | undefined,
  ): Promise<void> {
    const guardTargets = targets.map((target) => ({ id: target.id, label: target.label }));
    if (!dto.confirmDuplicate) {
      await this.guard.assertNoDuplicate(db, { userId, affiliateLinkId, targets: guardTargets });
    }
    const when = scheduledAt ?? new Date();
    const pacing = await this.planAccess.getChannelPacing(userId);
    await this.guard.assertCadence(db, {
      userId,
      targets: guardTargets,
      when,
      minIntervalMinutes: pacing.minIntervalMinutes ?? undefined,
    });
    await this.guard.assertDailyCap(db, {
      userId,
      targets: guardTargets,
      when,
      maxPostsPerDay: pacing.maxPostsPerDay,
    });
  }

  private assertWithinCharLimits(previews: ComposePreview[]): void {
    const over = previews.filter((preview) => preview.charCount > preview.charLimit);
    if (over.length > 0) {
      throw new BadRequestException({
        statusCode: 400,
        error: 'Bad Request',
        code: 'TEXT_TOO_LONG',
        message:
          'O link, o aviso de afiliado e a assinatura não cabem no limite de caracteres de um ou mais canais.',
        channels: over.map((preview) => ({
          connectionId: preview.connectionId,
          label: preview.label,
          charCount: preview.charCount,
          charLimit: preview.charLimit,
        })),
      });
    }
  }

  /**
   * Replay de um post ainda SCHEDULED: o 1º pedido pode ter morrido entre o commit e o enqueue (ou o Redis caiu e a
   * limpeza também falhou), e sem isto a chave repetida devolveria 200 e o post nunca sairia. O `jobId` é
   * determinístico: se o job já existe o BullMQ ignora, se sumiu ele volta. Em falha NÃO apaga o post (o 1º pedido
   * pode ter dado certo): responde 503 e o cliente repete a mesma chave.
   */
  private async reenqueueIfScheduled(replay: ComposeReplay): Promise<ComposeReplay> {
    const { id, status, scheduledAt } = replay.salesPost;
    if (status !== 'SCHEDULED') {
      return replay;
    }
    try {
      await this.dispatchQueue.enqueue(id, scheduledAt ?? undefined);
    } catch (error) {
      this.logger.error(
        `Falha ao reenfileirar o sales post ${id}: ${error instanceof Error ? error.message : 'erro'}`,
      );
      throw new ServiceUnavailableException(
        'Não foi possível confirmar o agendamento agora. Repita a mesma requisição, com a mesma Idempotency-Key.',
      );
    }
    return replay;
  }

  /**
   * O job tem `jobId` determinístico (retry-safe). Se o enqueue falhar, o post nunca será enviado: apaga
   * (escopado por usuário e ainda SCHEDULED) para não consumir cota nem prender a chave de idempotência.
   */
  private async enqueueOrCleanUp(userId: string, salesPostId: string, runAt: Date | undefined) {
    try {
      await this.dispatchQueue.enqueue(salesPostId, runAt);
    } catch (error) {
      this.logger.error(
        `Falha ao enfileirar o sales post ${salesPostId}: ${error instanceof Error ? error.message : 'erro'}`,
      );
      await this.prisma.salesPost.deleteMany({
        where: { id: salesPostId, userId, status: 'SCHEDULED' },
      });
      throw new ServiceUnavailableException(
        'Não foi possível enfileirar a publicação agora. Nada foi criado; tente novamente.',
      );
    }
  }

  /** Só https, sem credenciais embutidas na URL; a loja é conferida depois pelo host exato do provider. */
  private parseHttpsUrl(raw: string): URL {
    let url: URL;
    try {
      url = new URL(raw.trim());
    } catch {
      throw new BadRequestException('URL do produto inválida');
    }
    if (url.protocol !== 'https:') {
      throw new BadRequestException('Use uma URL https:// do produto');
    }
    if (url.username || url.password) {
      throw new BadRequestException('A URL do produto não pode conter usuário ou senha');
    }
    return url;
  }

  /** Destino: exatamente um entre lista e conexões; tudo do próprio usuário e ativo, ausência = 404. */
  private async resolveTargets(userId: string, dto: ComposeSalesPostDto): Promise<Target[]> {
    // `null` vale como ausente (o JSON pode trazer `"targetIds": null`).
    const channelListId = dto.channelListId ?? undefined;
    const targetIds = dto.targetIds ?? undefined;
    if ((channelListId !== undefined) === (targetIds !== undefined)) {
      throw new BadRequestException('Informe exatamente um entre channelListId e targetIds');
    }

    if (channelListId !== undefined) {
      const list = await this.prisma.channelList.findFirst({
        where: { id: channelListId, userId },
        select: { items: { select: { socialConnectionId: true } } },
      });
      if (!list) {
        throw new NotFoundException('Lista não encontrada');
      }
      const ids = list.items.map((item) => item.socialConnectionId);
      const connections = await this.findActiveConnections(userId, ids);
      if (connections.length === 0) {
        throw new BadRequestException('A lista não tem nenhum canal ativo');
      }
      return connections;
    }

    const ids = [...new Set(targetIds)];
    if (ids.length === 0) {
      throw new BadRequestException('Informe pelo menos um canal de destino');
    }
    const connections = await this.findActiveConnections(userId, ids);
    if (connections.length !== ids.length) {
      // Inexistente, de outro usuário ou inativa: a mesma resposta, sem revelar qual.
      throw new NotFoundException('Uma ou mais conexões selecionadas não foram encontradas');
    }
    return connections;
  }

  private async findActiveConnections(userId: string, ids: string[]): Promise<Target[]> {
    const rows = await this.prisma.socialConnection.findMany({
      where: { id: { in: ids }, userId, isActive: true },
      select: { id: true, platform: true, label: true },
    });
    return rows;
  }

  private findReusableLink(userId: string, marketplace: Marketplace, url: string) {
    return this.prisma.affiliateLink.findFirst({
      where: { userId, marketplace, input: url },
      select: { id: true, couponId: true },
    });
  }

  /** Cupom vendável em `when` (ACTIVE e dentro da validade, filtro único de BR-COUP-001); sem cupom ou vencido: null. */
  private async findActiveCoupon(couponId: string | null | undefined, when: Date) {
    if (!couponId) return null;
    return this.prisma.coupon.findFirst({
      where: { id: couponId, ...activeCouponWhere(when) },
      select: { code: true, kind: true, value: true, expiresAt: true },
    });
  }

  /**
   * Preço e preço original só quando o provider informa em BRL (o texto formata em reais): sem preço
   * oficial, ou em outra moeda, o anúncio sai sem preço. Nunca há desconto calculado.
   */
  private productFacts(product: ProductData) {
    const warnings: string[] = [];
    const inBrl = product.currency === 'BRL';
    const hasPrice = Number.isFinite(product.price);
    if (hasPrice && !inBrl) {
      warnings.push('O preço oficial não está em reais, então o anúncio sai sem preço.');
    }
    return {
      warnings,
      product: {
        name: product.title,
        description: product.description ?? '',
        price: inBrl && hasPrice ? (product.price as number) : null,
        originalPrice:
          inBrl && hasPrice && Number.isFinite(product.originalPrice)
            ? (product.originalPrice as number)
            : null,
      },
    };
  }

  private safeImageUrl(imageUrl: string | undefined): string | undefined {
    if (!imageUrl) {
      return undefined;
    }
    try {
      return new URL(imageUrl).protocol === 'https:' ? imageUrl : undefined;
    } catch {
      return undefined;
    }
  }

  private previewFor({ target, composed }: TargetText, hasImage: boolean): ComposePreview {
    const { text, limit } = composed;
    // Só quando a imagem de fato baixou o teto (hoje, o Telegram) o aviso diz de qual limite se trata.
    const photoNote =
      hasImage && limit < getChannelCharLimit(target.platform) ? ' (post com foto)' : '';
    const warnings: string[] = [];
    if (composed.truncated) {
      warnings.push(
        `Texto encurtado para caber no limite de ${limit} do canal ${target.platform}${photoNote}; link, aviso e assinatura foram mantidos`,
      );
    }
    if (!composed.fits) {
      warnings.push(
        `Texto com ${text.length} caracteres excede o limite de ${limit} do canal ${target.platform}${photoNote}: só o link, o aviso e a assinatura já não cabem`,
      );
    }
    return {
      connectionId: target.id,
      platform: target.platform,
      label: target.label,
      text,
      charCount: text.length,
      charLimit: limit,
      warnings,
    };
  }
}
