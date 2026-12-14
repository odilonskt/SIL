import { createHash } from 'crypto';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SocialPlatform } from '../../../generated/prisma/client';
import { MarketplaceProviderRegistry } from '../marketplace/marketplace-provider.registry';
import {
  MarketplaceTagsService,
  missingAffiliateTagMessage,
} from '../marketplace/marketplace-tags.service';
import { parseHttpsUrl } from '../shared/http/parse-https-url';
import { isBotUserAgent } from '../shared/http/is-bot-user-agent';
import { PlanAccessService } from '../shared/plan-access/plan-access.service';
import { PrismaService } from '../shared/prisma/prisma.service';
import { RedisService } from '../shared/redis/redis.service';
import { CreateAffiliateLinkDto } from './dto/create-affiliate-link.dto';
import { MAX_LIST_ITEMS } from '../shared/pagination/max-list-items';

const LINK_SELECT = {
  id: true,
  marketplace: true,
  input: true,
  generatedUrl: true,
  productId: true,
  createdAt: true,
} as const;

// Origem resolvida de um clique a partir do `?t=<salesPostTargetId>` do
// redirect — null quando não há origem válida (ver resolveClickOrigin).
interface ClickOrigin {
  salesPostTargetId: string;
  platform: SocialPlatform;
}

@Injectable()
export class AffiliateLinksService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly providerRegistry: MarketplaceProviderRegistry,
    private readonly configService: ConfigService,
    private readonly planAccess: PlanAccessService,
    private readonly marketplaceTags: MarketplaceTagsService,
    private readonly redis: RedisService,
  ) {}

  // couponId é parâmetro INTERNO (CouponsService.share); nunca vem do DTO HTTP.
  async create(userId: string, dto: CreateAffiliateLinkDto, couponId?: string) {
    await this.planAccess.assertCanGenerateAffiliateLink(userId);

    // Catálogo é compartilhado (Product não tem userId): checa só existência, antes da chamada externa (#927).
    if (dto.productId) {
      const product = await this.prisma.product.findUnique({
        where: { id: dto.productId },
        select: { id: true },
      });
      if (!product) throw new NotFoundException('Produto não encontrado');
    }

    // Caminho único de criação (controller, bot do Telegram, cupons): sem https o redirect /r/:id devolveria 404.
    parseHttpsUrl(dto.productUrl);

    const marketplace = this.providerRegistry.marketplaceFor(dto.productUrl, dto.marketplace);
    const affiliateTag = await this.marketplaceTags.getDecryptedTag(userId, marketplace);

    if (!affiliateTag) {
      throw new BadRequestException(missingAffiliateTagMessage(marketplace));
    }

    const provider = this.providerRegistry.resolve(marketplace);
    const { generatedUrl } = await provider.generateAffiliateLink({
      productUrl: dto.productUrl,
      affiliateTag,
    });

    // Trava própria dos links (não a das publicações) e só depois da chamada de rede: recontagem e create na mesma
    // transação, para requisições paralelas no limite não passarem (#63).
    const affiliateLink = await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`affiliate-link:${userId}`}::text, 0))`;
      await this.planAccess.assertCanGenerateAffiliateLink(userId, tx);
      const created = await tx.affiliateLink.create({
        data: {
          userId,
          marketplace,
          input: dto.productUrl,
          generatedUrl,
          productId: dto.productId,
          couponId,
        },
        select: LINK_SELECT,
      });
      await tx.auditLog.create({
        data: {
          action: 'AFFILIATE_LINK_GENERATED',
          entity: 'AffiliateLink',
          entityId: created.id,
          userId,
        },
      });
      return created;
    });

    return this.withShortUrl(affiliateLink);
  }

  async findAll(userId: string) {
    const links = await this.prisma.affiliateLink.findMany({
      where: { userId },
      select: LINK_SELECT,
      orderBy: { createdAt: 'desc' },
      take: MAX_LIST_ITEMS,
    });

    return links.map((link) => this.withShortUrl(link));
  }

  // Rastreia o clique antes de mandar o visitante pro marketplace — sem
  // isso, "cliques"/CTR na analytics seria um número inventado. Verifica
  // se link existe (sem ownership: qualquer um pode rastrear clicks em
  // qualquer link, porque isso é um redirect público acessível por URL).
  //
  // `salesPostTargetId` (query `?t=`) é opcional e nunca derruba o redirect:
  // ausente, inexistente ou de outro link é tratado como "sem origem" (clique
  // gravado normalmente, sem platform/salesPostTargetId) — cada passo abaixo
  // é isolado pra não misturar validação de origem, dedupe e classificação
  // de robô numa função só.
  async registerClickAndGetTarget(
    id: string,
    ip?: string,
    userAgent?: string,
    salesPostTargetId?: string,
  ): Promise<string> {
    const link = await this.prisma.affiliateLink.findUnique({
      where: { id },
      select: { generatedUrl: true },
    });

    // Só https: defesa em profundidade contra esquema perigoso (javascript:, data:) se um
    // generatedUrl ruim chegar ao banco; nada é gravado nem redirecionado.
    if (!link || !/^https:\/\//i.test(link.generatedUrl)) {
      throw new NotFoundException('Link não encontrado');
    }

    const origin = salesPostTargetId ? await this.resolveClickOrigin(id, salesPostTargetId) : null;

    if (await this.claimClickForDedupe(id, ip)) {
      await this.recordClick(id, { ip, userAgent, origin });
    }

    return link.generatedUrl;
  }

  // `t` só é aceito quando o SalesPostTarget pertence a um SalesPost que
  // aponta pro mesmo affiliateLink que está sendo clicado agora — nunca
  // confiamos no id só porque ele "parece" válido (ownership via a própria
  // cadeia do dado, não um `userId` do request: isto é um redirect público).
  private async resolveClickOrigin(
    affiliateLinkId: string,
    salesPostTargetId: string,
  ): Promise<ClickOrigin | null> {
    const target = await this.prisma.salesPostTarget.findUnique({
      where: { id: salesPostTargetId },
      select: {
        id: true,
        salesPost: { select: { affiliateLinkId: true } },
        platform: true,
        connection: { select: { platform: true } },
      },
    });

    if (!target || target.salesPost.affiliateLinkId !== affiliateLinkId) {
      return null;
    }

    return {
      salesPostTargetId: target.id,
      platform: target.connection?.platform ?? target.platform,
    };
  }

  // Sem IP não há chave de dedupe confiável (um hash fixo colapsaria todos
  // os cliques anônimos numa única chave): sempre considera "primeiro clique".
  private async claimClickForDedupe(affiliateLinkId: string, ip?: string): Promise<boolean> {
    if (!ip) {
      return true;
    }

    const key = `dedupe:affiliate-click:${affiliateLinkId}:${createHash('sha256').update(ip).digest('hex')}`;
    return this.redis.claimOnce(key, this.clickDedupSeconds());
  }

  private clickDedupSeconds(): number {
    return this.configService.get<number>('CLICK_DEDUP_SECONDS', 600);
  }

  private recordClick(
    affiliateLinkId: string,
    params: { ip?: string; userAgent?: string; origin: ClickOrigin | null },
  ) {
    const { ip, userAgent, origin } = params;
    return this.prisma.affiliateLinkClick.create({
      data: {
        affiliateLinkId,
        ip,
        userAgent,
        salesPostTargetId: origin?.salesPostTargetId ?? null,
        platform: origin?.platform ?? null,
        isBot: isBotUserAgent(userAgent),
      },
    });
  }

  shortUrlFor(affiliateLinkId: string, salesPostTargetId?: string): string {
    const baseUrl = this.configService.get<string>('API_BASE_URL') || 'http://localhost:3001';
    const base = `${baseUrl}/api/v1/r/${affiliateLinkId}`;
    return salesPostTargetId ? `${base}?t=${salesPostTargetId}` : base;
  }

  private withShortUrl<T extends { id: string }>(link: T): T & { shortUrl: string } {
    return { ...link, shortUrl: this.shortUrlFor(link.id) };
  }
}
