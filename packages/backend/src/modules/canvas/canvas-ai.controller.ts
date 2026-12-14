import { Body, Controller, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { CanvasAiService } from './canvas-ai.service';
import { CanvasSuggestionResponse, SuggestCanvasDto } from './dto/canvas-ai.dto';

// Chama o provedor pago: teto de requisições por IP além do limite por minuto e da cota mensal do plano
// (PlanAccessService). O menor dos dois throttlers vale (ver app.module.ts).
const AI_THROTTLE = {
  default: { limit: 10, ttl: 60_000 },
  'api-key': { limit: 10, ttl: 60_000 },
};

@ApiTags('canvas')
@Controller('canvas/ai')
export class CanvasAiController {
  constructor(private readonly service: CanvasAiService) {}

  @Post('suggest')
  @Throttle(AI_THROTTLE)
  suggest(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: SuggestCanvasDto,
  ): Promise<CanvasSuggestionResponse> {
    return this.service.suggest(user.userId, dto);
  }
}
