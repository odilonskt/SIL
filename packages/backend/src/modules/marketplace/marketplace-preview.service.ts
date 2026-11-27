import {
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Marketplace } from '../../../generated/prisma/client';
import { trackOutboundCalls } from '../shared/http/outbound-call-tracker';
import { PlanAccessService } from '../shared/plan-access/plan-access.service';
import { ProductData } from './interfaces/marketplace-provider.interface';
import { PreviewCache, previewCacheKey } from './marketplace-preview-cache';
import { MarketplaceProviderRegistry } from './marketplace-provider.registry';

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

    // Cota só com chamada externa de fato (ver trackOutboundCalls): rejeição local do provider
    // (URL inválida, host de outra loja, ID ausente), 501 (loja sem consulta de produto) e erro de
    // configuração antes de qualquer fetch não gastam cota. Critério adotado após ler mercado-livre,
    // ebay e shopee: todos validam URL/host/ID localmente e só então chamam fetchWithTimeout; um 4xx
    // posterior ("Produto não encontrado na API") ocorre DEPOIS da chamada e gasta cota.
    // Risco aceito (#375): a cota é lida em assertCanPreviewMarketplace e gravada só após o provider
    // responder, então requisições simultâneas do mesmo usuário podem passar do limite durante a
    // latência do provider. Mesmo padrão de assertCanGenerateAi; contido pelo @Throttle por IP e
    // pelo limite por minuto.
    const { result, called } = await trackOutboundCalls(() =>
      this.registry.resolve(marketplace).validateProductUrl(productUrl),
    );

    if (result.status === 'fulfilled') {
      this.cache.set(key, result.value);
      await this.recordUsage(userId, marketplace, true);
      return result.value;
    }

    if (called) await this.recordUsage(userId, marketplace, false);
    throw this.toClientError(marketplace, result.reason);
  }

  /** Falha ao gravar o uso não pode mascarar a resposta (ou o erro original do provider). */
  private async recordUsage(userId: string, marketplace: Marketplace, success: boolean) {
    try {
      await this.planAccess.recordMarketplacePreview(userId, marketplace, {
        cached: false,
        success,
      });
    } catch (error) {
      const name = error instanceof Error ? error.name : 'unknown';
      this.logger.error(`Falha ao registrar uso de preview em ${marketplace}: ${name}`);
    }
  }

  /**
   * Erros do próprio provider com mensagem nossa passam como estão: qualquer 4xx e o 501 ("não
   * expõe dados de produto", que nunca vai funcionar: 503 "tente de novo" seria enganoso). Timeout,
   * falha de rede e demais 5xx viram um 503 amigável: sem corpo bruto, stack nem credencial.
   */
  private toClientError(marketplace: Marketplace, error: unknown): HttpException {
    if (
      error instanceof HttpException &&
      (error.getStatus() < 500 || error.getStatus() === HttpStatus.NOT_IMPLEMENTED)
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
