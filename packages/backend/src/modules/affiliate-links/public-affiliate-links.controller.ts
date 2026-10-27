import { Controller, Get, Req, UseGuards, UseInterceptors } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { SkipThrottle, Throttle } from '@nestjs/throttler';
import { Public } from '../auth/decorators/public.decorator';
import { ApiKeyThrottlerGuard } from '../api-keys/guards/api-key-throttler.guard';
import { ApiKeyGuard, ApiKeyRequest } from '../api-keys/guards/api-key.guard';
import { ApiKeyAuditInterceptor } from '../api-keys/interceptors/api-key-audit.interceptor';
import { requireApiKeyUserId } from '../api-keys/utils/require-api-key-user-id';
import { AffiliateLinksService } from './affiliate-links.service';

// Mesmo bloco de guards/interceptor/throttle de PublicProductsController:
// limite por chave (api-key), não por IP (default).
// O dono vem sempre da chave (request.apiKeyUserId), nunca da query: não há
// DTO de query, então um ?userId= enviado pelo cliente é simplesmente ignorado.
@ApiTags('public-api')
@Public()
@UseGuards(ApiKeyGuard, ApiKeyThrottlerGuard)
@UseInterceptors(ApiKeyAuditInterceptor)
@SkipThrottle({ default: true })
@Throttle({ 'api-key': { limit: 60, ttl: 60000 } })
@Controller('public-api/affiliate-links')
export class PublicAffiliateLinksController {
  constructor(private readonly affiliateLinksService: AffiliateLinksService) {}

  @Get()
  findAll(@Req() request: ApiKeyRequest) {
    return this.affiliateLinksService.findAll(requireApiKeyUserId(request));
  }
}
