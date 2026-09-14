import { Controller, Get, Query, UseGuards, UseInterceptors } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Public } from '../auth/decorators/public.decorator';
import { ApiKeyThrottlerGuard } from '../api-keys/guards/api-key-throttler.guard';
import { ApiKeyGuard } from '../api-keys/guards/api-key.guard';
import { ApiKeyAuditInterceptor } from '../api-keys/interceptors/api-key-audit.interceptor';
import { ProductsService } from './products.service';

@ApiTags('public-api')
@Public()
@UseGuards(ApiKeyGuard, ApiKeyThrottlerGuard)
@UseInterceptors(ApiKeyAuditInterceptor)
@Throttle({ 'api-key': { limit: 60, ttl: 60000 } })
@Controller('public-api/products')
export class PublicProductsController {
  constructor(private readonly productsService: ProductsService) {}

  @Get('random')
  random(@Query('category') categoryId?: string) {
    return this.productsService.findRandomApproved(categoryId);
  }
}
