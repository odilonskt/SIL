import { HttpException, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { Marketplace } from '../../../generated/prisma/client';
import { PlanAccessService } from '../shared/plan-access/plan-access.service';
import { ProductData } from './interfaces/marketplace-provider.interface';
import { PreviewCache, previewCacheKey } from './marketplace-preview-cache';
import { MarketplaceProviderRegistry } from './marketplace-provider.registry';
import { MarketplaceTagsService } from './marketplace-tags.service';

/** Cache curto: o suficiente para colar o mesmo link duas vezes sem nova chamada externa. */
export const PREVIEW_CACHE_TTL_MS = 5 * 60_000;
const PREVIEW_CACHE_MAX_ENTRIES = 500;

@Injectable()
export class MarketplacePreviewService {
  private readonly logger = new Logger(MarketplacePreviewService.name);
  private readonly cache = new PreviewCache<ProductData>(
    PREVIEW_CACHE_TTL_MS,
    PREVIEW_CACHE_MAX_ENTRIES,
  );

  constructor(
    private readonly registry: MarketplaceProviderRegistry,
    private readonly planAccess: PlanAccessService,
    private readonly tags: MarketplaceTagsService,
  ) {}

  async preview(userId: string, marketplace: Marketplace, productUrl: string) {
    await this.planAccess.assertCanPreviewMarketplace(userId);

    const key = previewCacheKey(marketplace, productUrl);
    const cached = this.cache.get(key);
    if (cached) {
      await this.planAccess.recordMarketplacePreview(userId, marketplace, {
        cached: true,
        success: true,
      });
      return cached;
    }

    try {
      const credential = await this.tags.getDecryptedTag(userId, marketplace);
      const data = await this.registry
        .resolve(marketplace)
        .validateProductUrl(productUrl, credential ?? undefined);
      this.cache.set(key, data);
      await this.planAccess.recordMarketplacePreview(userId, marketplace, {
        cached: false,
        success: true,
      });
      return data;
    } catch (error) {
      // Chamou (ou tentou chamar) o provider: gasta cota mesmo com erro.
      await this.planAccess.recordMarketplacePreview(userId, marketplace, {
        cached: false,
        success: false,
      });
      throw this.toClientError(marketplace, error);
    }
  }

  /**
   * Erros de validação do próprio provider (4xx, mensagem nossa) passam como estão. Timeout,
   * falha de rede e 5xx viram um 503 amigável: sem corpo bruto, stack nem credencial do provedor.
   */
  private toClientError(marketplace: Marketplace, error: unknown): HttpException {
    if (error instanceof HttpException && error.getStatus() < 500) {
      return error;
    }
    const name = error instanceof Error ? error.name : 'unknown';
    this.logger.warn(`Preview falhou em ${marketplace}: ${name}`);
    return new ServiceUnavailableException(
      'Não foi possível consultar a loja agora. Tente novamente em instantes.',
    );
  }
}
