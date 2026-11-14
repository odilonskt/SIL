import { Controller, Get, Req, UseGuards, UseInterceptors } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { SkipThrottle, Throttle } from '@nestjs/throttler';
import { Public } from '../auth/decorators/public.decorator';
import { ApiKeyThrottlerGuard } from '../api-keys/guards/api-key-throttler.guard';
import { ApiKeyGuard, ApiKeyRequest } from '../api-keys/guards/api-key.guard';
import { ApiKeyAuditInterceptor } from '../api-keys/interceptors/api-key-audit.interceptor';
import { requireApiKeyUserId } from '../api-keys/utils/require-api-key-user-id';
import { AnalyticsService } from './analytics.service';

// Mesmo bloco de guards/interceptor/throttle de PublicProductsController.
// Cada rota delega a um método existente de AnalyticsService com o dono da
// chave; nenhum parâmetro do cliente decide de quem são os dados.
@ApiTags('public-api')
@Public()
@UseGuards(ApiKeyGuard, ApiKeyThrottlerGuard)
@UseInterceptors(ApiKeyAuditInterceptor)
@SkipThrottle({ default: true })
@Throttle({ 'api-key': { limit: 60, ttl: 60000 } })
@Controller('public-api/analytics')
export class PublicAnalyticsController {
  constructor(private readonly analyticsService: AnalyticsService) {}

  @Get('stats')
  getStats(@Req() request: ApiKeyRequest) {
    return this.analyticsService.getUserStats(requireApiKeyUserId(request));
  }

  @Get('clicks-by-marketplace')
  getClicksByMarketplace(@Req() request: ApiKeyRequest) {
    return this.analyticsService.getUserClicksByMarketplace(requireApiKeyUserId(request));
  }

  @Get('clicks-by-category')
  getClicksByCategory(@Req() request: ApiKeyRequest) {
    return this.analyticsService.getUserClicksByCategory(requireApiKeyUserId(request));
  }

  @Get('top-products')
  getTopProducts(@Req() request: ApiKeyRequest) {
    return this.analyticsService.getUserTopProducts(requireApiKeyUserId(request));
  }

  @Get('affiliate-links')
  getAffiliateLinks(@Req() request: ApiKeyRequest) {
    return this.analyticsService.getAffiliateLinkAnalytics(requireApiKeyUserId(request));
  }
}
