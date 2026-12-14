import { Controller, Get, Param, Query, Req, UseGuards, UseInterceptors } from '@nestjs/common';
import { ParseUUIDPipe } from '../shared/validation/parse-uuid.pipe';
import { ApiTags } from '@nestjs/swagger';
import { SkipThrottle, Throttle } from '@nestjs/throttler';
import { Public } from '../auth/decorators/public.decorator';
import { ApiKeyThrottlerGuard } from '../api-keys/guards/api-key-throttler.guard';
import { ApiKeyGuard, ApiKeyRequest } from '../api-keys/guards/api-key.guard';
import { ApiKeyAuditInterceptor } from '../api-keys/interceptors/api-key-audit.interceptor';
import { requireApiKeyUserId } from '../api-keys/utils/require-api-key-user-id';
import { ProductsService } from './products.service';

export const PUBLIC_PRODUCTS_DEFAULT_LIMIT = 10;
export const PUBLIC_PRODUCTS_MAX_LIMIT = 50;

type WithSuggestedBy<T> = T & { suggestedByUserId?: unknown };

// Query string chega como texto; valor ausente ou não numérico vira o padrão
// em vez de 400, e o resultado é forçado para dentro de [min, max].
function toBoundedInt(raw: string | undefined, fallback: number, min: number, max: number): number {
  const parsed = raw === undefined ? Number.NaN : Number.parseInt(raw, 10);
  if (Number.isNaN(parsed)) {
    return fallback;
  }
  return Math.min(Math.max(parsed, min), max);
}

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

  // Parâmetros individuais (e não um DTO): com forbidNonWhitelisted global,
  // um DTO responderia 400 a qualquer parâmetro extra; aqui extras são ignorados.
  @Get()
  async findAll(
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('category') categoryId?: string,
    @Query('search') search?: string,
  ) {
    const result = await this.productsService.findAll(
      toBoundedInt(page, 1, 1, Number.MAX_SAFE_INTEGER),
      toBoundedInt(limit, PUBLIC_PRODUCTS_DEFAULT_LIMIT, 1, PUBLIC_PRODUCTS_MAX_LIMIT),
      categoryId,
      search,
    );

    // suggestedByUserId é o id interno de quem sugeriu o produto: não sai pela API de integração. O service já
    // devolve uma lista explícita de campos sem ele; este corte fica como defesa em profundidade.
    return {
      ...result,
      products: result.products.map(
        ({
          suggestedByUserId: _omit,
          ...product
        }: WithSuggestedBy<(typeof result.products)[number]>) => product,
      ),
    };
  }

  // Precisa ficar declarado antes de ':id', senão ':id' captura "random". O link devolvido é sempre o do dono
  // da chave (request.apiKeyUserId), nunca o de outro usuário; sem link dele, `affiliateLinks` vem vazio.
  @Get('random')
  random(@Req() request: ApiKeyRequest, @Query('category') categoryId?: string) {
    return this.productsService.findRandomApproved(categoryId, requireApiKeyUserId(request));
  }

  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.productsService.findApprovedSummary(id);
  }
}
