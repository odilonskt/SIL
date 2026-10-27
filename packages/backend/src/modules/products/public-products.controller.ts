import { Controller, Get, Query, UseGuards, UseInterceptors } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { SkipThrottle, Throttle } from '@nestjs/throttler';
import { Public } from '../auth/decorators/public.decorator';
import { ApiKeyThrottlerGuard } from '../api-keys/guards/api-key-throttler.guard';
import { ApiKeyGuard } from '../api-keys/guards/api-key.guard';
import { ApiKeyAuditInterceptor } from '../api-keys/interceptors/api-key-audit.interceptor';
import { ProductsService } from './products.service';

const MAX_PAGE_SIZE = 50;

// SkipThrottle no limite global por IP (default): esta rota já é limitada
// por chave de API via ApiKeyThrottlerGuard abaixo — várias integrações
// atrás do mesmo IP corporativo não devem dividir um teto por IP também.
@ApiTags('public-api')
@Public()
@UseGuards(ApiKeyGuard, ApiKeyThrottlerGuard)
@UseInterceptors(ApiKeyAuditInterceptor)
@SkipThrottle({ default: true })
@Throttle({ 'api-key': { limit: 60, ttl: 60000 } })
@Controller('public-api/products')
export class PublicProductsController {
  constructor(private readonly productsService: ProductsService) {}

  @Get()
  list(
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('category') categoryId?: string,
    @Query('search') search?: string,
  ) {
    const safePage = Math.max(Math.trunc(Number(page)) || 1, 1);
    const safeLimit = Math.min(Math.max(Math.trunc(Number(limit)) || 10, 1), MAX_PAGE_SIZE);
    return this.productsService.findAll(safePage, safeLimit, categoryId, search);
  }

  @Get('random')
  random(@Query('category') categoryId?: string) {
    return this.productsService.findRandomApproved(categoryId);
  }
}
