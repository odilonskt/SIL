import { createHash } from 'node:crypto';
import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { SocialPlatform } from '../../../generated/prisma/client';
import { AffiliateLinksService } from '../affiliate-links/affiliate-links.service';
import { lockUserPublishing, PublishGuardService } from '../automation/publish-guard.service';
import { SalesPostsService } from '../automation/sales-posts.service';
import { PlanAccessService } from '../shared/plan-access/plan-access.service';
import { PrismaService } from '../shared/prisma/prisma.service';
import { PublicPostDto } from './dto/public-post.dto';
import { hasForeignLink } from './own-link-only';

// Publicar sem aprovação não alcança o WhatsApp em grupos (caminho não oficial, risco de banimento) nem o feed
// público do SIL: nesses canais a chave só cria rascunho, até o dono do produto decidir o contrário.
const DRAFT_ONLY_PLATFORMS: readonly SocialPlatform[] = ['WHATSAPP_ZAPI', 'SAAS_FEED'];
// Rascunho não consome cota: sem teto, um modelo em laço encheria a fila de aprovação.
const MAX_OPEN_API_DRAFTS = 20;
// Um modelo que repete a chamada recebe o mesmo post, em vez de publicar de novo.
const REPEAT_WINDOW_MS = 24 * 60 * 60 * 1000;

export type PublicPostMode = 'draft' | 'publish';

/** Escrita pela chave de API (MCP): rascunho para aprovar no painel, ou publicação direta (BR-API-WRITE). */
@Injectable()
export class PublicPostsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly planAccess: PlanAccessService,
    private readonly affiliateLinks: AffiliateLinksService,
    private readonly guard: PublishGuardService,
    private readonly salesPosts: SalesPostsService,
  ) {}

  async listChannels(userId: string) {
    await this.assertCanAutomate(userId);
    const channels = await this.prisma.socialConnection.findMany({
      where: { userId, isActive: true },
      select: { id: true, label: true, platform: true },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    return channels.map((channel) => ({
      ...channel,
      directPublish: !DRAFT_ONLY_PLATFORMS.includes(channel.platform),
    }));
  }

  async create(userId: string, apiKeyId: string, dto: PublicPostDto, mode: PublicPostMode) {
    await this.assertCanAutomate(userId);

    const link = await this.prisma.affiliateLink.findFirst({
      where: { id: dto.affiliateLinkId, userId },
      select: { id: true, generatedUrl: true, product: { select: { status: true } } },
    });
    if (!link) {
      throw new NotFoundException('Link de afiliado não encontrado');
    }
    if (link.product && link.product.status !== 'APPROVED') {
      throw new ForbiddenException(
        'O produto vinculado a este link ainda não foi aprovado para divulgação',
      );
    }

    const connections = await this.prisma.socialConnection.findMany({
      where: { id: { in: dto.connectionIds }, userId, isActive: true },
      select: { id: true, label: true, platform: true },
    });
    if (connections.length !== dto.connectionIds.length) {
      throw new NotFoundException('Uma ou mais conexões selecionadas não foram encontradas');
    }
    await this.planAccess.assertCanUsePlatforms(
      userId,
      connections.map((connection) => connection.platform),
    );
    if (
      mode === 'publish' &&
      connections.some((connection) => DRAFT_ONLY_PLATFORMS.includes(connection.platform))
    ) {
      throw new ForbiddenException(
        'WhatsApp em grupos e o feed do SIL só aceitam rascunho: crie o rascunho e aprove no painel',
      );
    }

    const shortUrl = this.affiliateLinks.shortUrlFor(link.id);
    const allowed = [shortUrl, link.generatedUrl];
    if (hasForeignLink(dto.message, allowed)) {
      throw new BadRequestException(
        `O texto só pode conter o link de afiliado escolhido (${shortUrl}). Remova os outros endereços.`,
      );
    }
    const message = allowed.some((url) => dto.message.includes(url))
      ? dto.message
      : `${dto.message}\n\n${shortUrl}`;
    const hash = createHash('sha256')
      .update(JSON.stringify([mode, dto.message, [...dto.connectionIds].sort(), link.id]))
      .digest('hex');
    const status = mode === 'publish' ? ('SCHEDULED' as const) : ('DRAFT' as const);

    // Sob a trava por usuário: repetição, teto e limites são conferidos e o post é criado, sem corrida.
    const post = await this.prisma.$transaction(async (tx) => {
      await lockUserPublishing(tx, userId);
      const repeated = await tx.salesPost.findFirst({
        where: {
          userId,
          idempotencyHash: hash,
          createdAt: { gte: new Date(Date.now() - REPEAT_WINDOW_MS) },
          status: { notIn: ['FAILED', 'CANCELED'] },
        },
        select: { id: true, status: true },
      });
      if (repeated) {
        return { ...repeated, duplicate: true };
      }

      if (mode === 'draft') {
        const open = await tx.salesPost.count({
          where: { userId, status: 'DRAFT', apiKeyId: { not: null } },
        });
        if (open >= MAX_OPEN_API_DRAFTS) {
          throw new HttpException(
            `Há ${MAX_OPEN_API_DRAFTS} rascunhos da IA esperando aprovação. Aprove ou rejeite antes de criar outro.`,
            HttpStatus.TOO_MANY_REQUESTS,
          );
        }
      } else {
        const when = new Date();
        await this.planAccess.assertCanPublish(userId, tx);
        await this.guard.assertNoDuplicate(tx, {
          userId,
          affiliateLinkId: link.id,
          targets: connections,
        });
        const pacing = await this.planAccess.getChannelPacing(userId);
        await this.guard.assertCadence(tx, {
          userId,
          targets: connections,
          when,
          minIntervalMinutes: pacing.minIntervalMinutes ?? undefined,
        });
        await this.guard.assertDailyCap(tx, {
          userId,
          targets: connections,
          when,
          maxPostsPerDay: pacing.maxPostsPerDay,
        });
      }

      const created = await tx.salesPost.create({
        data: {
          userId,
          apiKeyId,
          message,
          affiliateLinkId: link.id,
          idempotencyHash: hash,
          status,
          targets: {
            create: connections.map((connection) => ({ connectionId: connection.id, status })),
          },
        },
        select: { id: true, status: true },
      });
      await tx.auditLog.create({
        data: {
          action: mode === 'publish' ? 'SALES_POST_API_PUBLISH' : 'SALES_POST_API_DRAFT',
          entity: 'SalesPost',
          entityId: created.id,
          userId,
        },
      });
      return { ...created, duplicate: false };
    });

    if (mode === 'publish' && !post.duplicate) {
      await this.salesPosts.enqueueOrFail(post.id);
    }
    return { id: post.id, status: post.status, duplicate: post.duplicate };
  }

  // O mesmo que as rotas do painel exigem: conta ativa e plano com automação (PlanFeatureGuard).
  private async assertCanAutomate(userId: string): Promise<void> {
    await this.planAccess.assertUserActive(userId);
    if (!(await this.planAccess.hasAutomationAccess(userId))) {
      throw new ForbiddenException('O plano atual da conta não inclui automação de divulgação');
    }
  }
}
