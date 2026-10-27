import { Controller, Get, Req, UseGuards, UseInterceptors } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { SkipThrottle, Throttle } from '@nestjs/throttler';
import { ApiKeyThrottlerGuard } from '../api-keys/guards/api-key-throttler.guard';
import { ApiKeyGuard, ApiKeyRequest } from '../api-keys/guards/api-key.guard';
import { ApiKeyAuditInterceptor } from '../api-keys/interceptors/api-key-audit.interceptor';
import { Public } from '../auth/decorators/public.decorator';
import { AnalyticsService } from './analytics.service';

// Métricas do dono da chave de API. O userId vem sempre de request.apiKeyUserId
// (definido pelo ApiKeyGuard), nunca de query/body.
@ApiTags('public-api')
@Public()
@UseGuards(ApiKeyGuard, ApiKeyThrottlerGuard)
@UseInterceptors(ApiKeyAuditInterceptor)
@SkipThrottle({ default: true })
@Throttle({ 'api-key': { limit: 60, ttl: 60000 } })
@Controller('public-api/metrics')
export class PublicMetricsController {
  constructor(private readonly analyticsService: AnalyticsService) {}

  @Get('stats')
  stats(@Req() req: ApiKeyRequest) {
    return this.analyticsService.getUserStats(this.ownerId(req));
  }

  @Get('top-products')
  topProducts(@Req() req: ApiKeyRequest) {
    return this.analyticsService.getUserTopProducts(this.ownerId(req));
  }

  @Get('clicks-by-marketplace')
  clicksByMarketplace(@Req() req: ApiKeyRequest) {
    return this.analyticsService.getUserClicksByMarketplace(this.ownerId(req));
  }

  private ownerId(req: ApiKeyRequest): string {
    // O guard já rejeita requisições sem chave válida; isto é defesa em profundidade.
    if (!req.apiKeyUserId) {
      throw new Error('apiKeyUserId ausente: ApiKeyGuard não executou');
    }
    return req.apiKeyUserId;
  }
}
