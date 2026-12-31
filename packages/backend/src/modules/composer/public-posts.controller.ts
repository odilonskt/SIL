import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Post,
  Req,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { SkipThrottle, Throttle } from '@nestjs/throttler';
import { ApiKeyThrottlerGuard } from '../api-keys/guards/api-key-throttler.guard';
import { ApiKeyGuard, ApiKeyRequest } from '../api-keys/guards/api-key.guard';
import { ApiKeyAuditInterceptor } from '../api-keys/interceptors/api-key-audit.interceptor';
import { requireApiKeyUserId } from '../api-keys/utils/require-api-key-user-id';
import { Public } from '../auth/decorators/public.decorator';
import { PublicPostDto } from './dto/public-post.dto';
import { PublicPostsService } from './public-posts.service';

// Mesmo bloco das outras rotas públicas, com limite menor porque estas escrevem. O dono vem sempre da chave.
@ApiTags('public-api')
@Public()
@UseGuards(ApiKeyGuard, ApiKeyThrottlerGuard)
@UseInterceptors(ApiKeyAuditInterceptor)
@SkipThrottle({ default: true })
@Throttle({ 'api-key': { limit: 10, ttl: 60000 } })
@Controller('public-api')
export class PublicPostsController {
  constructor(private readonly service: PublicPostsService) {}

  @Get('channels')
  listChannels(@Req() request: ApiKeyRequest) {
    this.assertWrite(request, 'DRAFT');
    return this.service.listChannels(requireApiKeyUserId(request));
  }

  @Post('posts/drafts')
  createDraft(@Req() request: ApiKeyRequest, @Body() dto: PublicPostDto) {
    this.assertWrite(request, 'DRAFT');
    return this.service.create(requireApiKeyUserId(request), request.apiKeyId!, dto, 'draft');
  }

  @Post('posts')
  publish(@Req() request: ApiKeyRequest, @Body() dto: PublicPostDto) {
    this.assertWrite(request, 'PUBLISH');
    return this.service.create(requireApiKeyUserId(request), request.apiKeyId!, dto, 'publish');
  }

  // Compara o nível por extenso: valor ausente ou desconhecido recusa.
  private assertWrite(request: ApiKeyRequest, needed: 'DRAFT' | 'PUBLISH'): void {
    const access = request.apiKeyWriteAccess;
    const allowed = access === 'PUBLISH' || (needed === 'DRAFT' && access === 'DRAFT');
    if (!allowed) {
      throw new ForbiddenException(
        needed === 'PUBLISH'
          ? 'Esta chave não pode publicar direto. Crie em Credenciais uma chave com essa permissão'
          : 'Esta chave é só de leitura. Crie em Credenciais uma chave que possa criar rascunhos',
      );
    }
  }
}
