import { Body, Controller, Headers, HttpCode, HttpStatus, Post, Res } from '@nestjs/common';
import { ApiHeader, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { ComposerService } from './composer.service';
import { ComposeSalesPostDto, GenerateSalesPostDto } from './dto/compose-sales-post.dto';

@ApiTags('composer')
@Controller('sales-posts')
export class ComposerController {
  constructor(private readonly service: ComposerService) {}

  /**
   * "Gerar promoção": da URL ao anúncio (dados oficiais da loja, link de afiliado do usuário, texto por IA ou por
   * regras). Não cria post: o texto revisado volta em `compose` como `text`.
   */
  @Throttle({ default: { limit: 10, ttl: 60_000 }, 'api-key': { limit: 10, ttl: 60_000 } })
  @Post('generate')
  @HttpCode(HttpStatus.OK)
  generate(@CurrentUser() user: AuthenticatedUser, @Body() dto: GenerateSalesPostDto) {
    return this.service.generate(user.userId, dto.productUrl);
  }

  /**
   * `mode: draft` (padrão) cria o rascunho e devolve a prévia por canal, sem publicar. `publish` e `schedule`
   * exigem `Idempotency-Key`: a mesma chave com o mesmo corpo devolve o mesmo post (200, `replayed: true`).
   * Erros: 409 `DUPLICATE_POST` (reenvie com `confirmDuplicate`), 429 `CADENCE_TOO_SOON` (`nextAvailableAt`),
   * 403 cota do plano, 422 chave reutilizada com outro corpo. Cada compose pode consultar a API oficial da loja:
   * teto próprio nos DOIS throttlers (default e api-key).
   */
  @Throttle({ default: { limit: 10, ttl: 60_000 }, 'api-key': { limit: 10, ttl: 60_000 } })
  @Post('compose')
  @HttpCode(HttpStatus.CREATED)
  @ApiHeader({
    name: 'Idempotency-Key',
    required: false,
    description: 'Obrigatório com mode publish ou schedule (8 a 128 caracteres).',
  })
  async compose(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: ComposeSalesPostDto,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.service.compose(user.userId, dto, idempotencyKey);
    if (result.replayed) {
      res.status(HttpStatus.OK);
    }
    return result;
  }
}
