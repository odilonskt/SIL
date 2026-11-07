import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { ComposerService } from './composer.service';
import { ComposeSalesPostDto } from './dto/compose-sales-post.dto';

@ApiTags('composer')
@Controller('sales-posts')
export class ComposerController {
  constructor(private readonly service: ComposerService) {}

  /** Modo rascunho: cria o SalesPost DRAFT e devolve a prévia por canal. Não publica nada. */
  @Post('compose')
  @HttpCode(HttpStatus.CREATED)
  compose(@CurrentUser() user: AuthenticatedUser, @Body() dto: ComposeSalesPostDto) {
    return this.service.compose(user.userId, dto);
  }
}
