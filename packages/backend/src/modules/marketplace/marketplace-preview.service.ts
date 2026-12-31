import {
  HttpException,
  Injectable,
  Logger,
  NotImplementedException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Marketplace } from '../../../generated/prisma/client';
import { PlanAccessService } from '../shared/plan-access/plan-access.service';
import { ProductData } from './interfaces/marketplace-provider.interface';
import { PreviewCache, previewCacheKey } from './marketplace-preview-cache';
import { MarketplaceProviderRegistry } from './marketplace-provider.registry';
import { MarketplaceTagsService } from './marketplace-tags.service';
import { ProductPageScannerService } from './product-page-scanner.service';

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
    private readonly scanner: ProductPageScannerService,
  ) {}

  async preview(userId: string, chosen: Marketplace | undefined, productUrl: string) {
    const marketplace = this.registry.marketplaceFor(productUrl, chosen);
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
      const official = await this.registry
        .resolve(marketplace)
        .validateProductUrl(productUrl, credential ?? undefined);
      const completed = await this.completeFromPage(marketplace, productUrl, official);
      const { cacheable } = completed;
      // Algumas lojas devolvem a imagem em `http:` ou `//`, e o produto e o post só aceitam https.
      const imageUrl = completed.data.imageUrl?.replace(/^(http:)?\/\//i, 'https://');
      const data =
        imageUrl === completed.data.imageUrl ? completed.data : { ...completed.data, imageUrl };
      if (cacheable) {
        this.cache.set(key, data);
      }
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
   * API oficial primeiro; a leitura da página (BR-MON-006) só preenche o que ela não trouxe e só roda se faltar algo.
   * Faz parte da mesma pré-visualização (mesma cota, mesmo cache) e a falha dela nunca derruba o resultado oficial,
   * mas um resultado vindo de leitura que falhou ou foi limitada NÃO vai para o cache (`cacheable: false`).
   */
  private async completeFromPage(
    marketplace: Marketplace,
    productUrl: string,
    data: ProductData,
  ): Promise<{ data: ProductData; cacheable: boolean }> {
    if (data.title && data.price !== undefined && data.imageUrl) {
      return { data, cacheable: true };
    }
    try {
      const page = await this.scanner.scan(marketplace, productUrl);
      const patch: Partial<ProductData> = {};
      if (!data.title && page.title) patch.title = page.title;
      if (!data.imageUrl && page.imageUrl) patch.imageUrl = page.imageUrl;
      if (data.price === undefined && page.price !== undefined) {
        patch.price = page.price;
        if (!data.currency && page.currency) patch.currency = page.currency;
      }
      return {
        data: Object.keys(patch).length > 0 ? { ...data, ...patch } : data,
        cacheable: true,
      };
    } catch (error) {
      const name = error instanceof Error ? error.name : 'unknown';
      this.logger.warn(`Leitura da página falhou em ${marketplace}: ${name}`);
      return { data, cacheable: false };
    }
  }

  /**
   * Erros de validação do próprio provider (4xx, mensagem nossa) passam como estão. Timeout,
   * falha de rede e 5xx viram um 503 amigável: sem corpo bruto, stack nem credencial do provedor.
   */
  private toClientError(marketplace: Marketplace, error: unknown): HttpException {
    // 501 (loja sem prévia) e 503 (ex.: ML sem token) lançados pelo provider são mensagens nossas.
    if (
      error instanceof HttpException &&
      (error.getStatus() < 500 ||
        error instanceof NotImplementedException ||
        error instanceof ServiceUnavailableException)
    ) {
      return error;
    }
    const name = error instanceof Error ? error.name : 'unknown';
    this.logger.warn(`Preview falhou em ${marketplace}: ${name}`);
    return new ServiceUnavailableException(
      'Não foi possível consultar a loja agora. Tente novamente em instantes.',
    );
  }
}
