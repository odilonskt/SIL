import { Controller, Get } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { BotsStatusService } from './bots-status.service';

/** JWT e rate limit vêm dos guards globais. Rota estática: não colide com `bots/templates`. */
@ApiTags('bots')
@Controller('bots')
export class BotsStatusController {
  constructor(private readonly service: BotsStatusService) {}

  @Get('status')
  status(@CurrentUser() user: AuthenticatedUser) {
    return this.service.getStatus(user.userId);
  }
}
