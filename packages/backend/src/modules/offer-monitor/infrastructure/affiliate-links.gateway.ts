import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotImplementedException,
} from '@nestjs/common';
import { Marketplace } from '../../../../generated/prisma/client';
import { AffiliateLinksService } from '../../affiliate-links/affiliate-links.service';
import { AffiliateLinkGateway, AffiliateLinkResult } from '../domain/monitor.ports';

/**
 * Link de afiliado pelo caminho oficial do SIL (tag do PRÓPRIO usuário, cota de links do plano). Recusa de negócio
 * vira motivo de descarte; qualquer outro erro sobe (conta como falha do ciclo).
 */
@Injectable()
export class AffiliateLinksGateway extends AffiliateLinkGateway {
  constructor(private readonly links: AffiliateLinksService) {
    super();
  }

  async create(
    userId: string,
    marketplace: string,
    productUrl: string,
  ): Promise<AffiliateLinkResult> {
    try {
      const link = await this.links.create(userId, {
        marketplace: marketplace as Marketplace,
        productUrl,
      });
      return { ok: true, affiliateLinkId: link.id, shortUrl: link.shortUrl };
    } catch (error) {
      if (error instanceof ForbiddenException) {
        return { ok: false, reason: 'PLAN_LIMIT' };
      }
      if (error instanceof BadRequestException || error instanceof NotImplementedException) {
        return { ok: false, reason: 'NO_AFFILIATE_LINK' };
      }
      throw error;
    }
  }
}
