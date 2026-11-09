import { Body, Controller, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { DeterministicCopyService } from './deterministic-copy.service';
import { AutoCopyDto } from './dto/auto-copy.dto';

@ApiTags('content')
@Controller('content-templates')
export class DeterministicCopyController {
  constructor(private readonly service: DeterministicCopyService) {}

  /** Monta o texto do anúncio por regras, sem IA: alternativa gratuita e reprodutível ao `ai-generate`. */
  @Post('auto-copy')
  autoCopy(@CurrentUser() user: AuthenticatedUser, @Body() dto: AutoCopyDto) {
    return this.service.compose(user.userId, dto);
  }
}
