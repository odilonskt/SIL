import { Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { ParseUUIDPipe } from '../shared/validation/parse-uuid.pipe';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { ConnectionMonitorService } from './connection-monitor.service';
import { BotsSummaryQueryDto } from './dto/bots-summary-query.dto';
import { ListConnectionLogsQueryDto } from './dto/list-connection-logs-query.dto';
import { PlanFeatureGuard } from './guards/plan-feature.guard';

/** Painel de bots do usuário: exige plano com automação (mesma regra das conexões). */
@ApiTags('automation')
@UseGuards(PlanFeatureGuard)
@Controller('automation/bots')
export class ConnectionMonitorController {
  constructor(private readonly service: ConnectionMonitorService) {}

  @Get('logs')
  logs(@CurrentUser() user: AuthenticatedUser, @Query() query: ListConnectionLogsQueryDto) {
    return this.service.findLogs(user.userId, query);
  }

  @Get('summary')
  summary(@CurrentUser() user: AuthenticatedUser, @Query() query: BotsSummaryQueryDto) {
    return this.service.summary(user.userId, query.days ?? 30);
  }

  // Cada teste chama a API do Telegram/WhatsApp com o token do próprio usuário: limite mais baixo que o global.
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @Post(':id/test')
  test(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.testConnection(user.userId, id);
  }
}
