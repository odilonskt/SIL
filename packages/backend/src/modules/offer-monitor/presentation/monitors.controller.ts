import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ParseUUIDPipe } from '../../shared/validation/parse-uuid.pipe';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { AuthenticatedUser } from '../../auth/interfaces/authenticated-user.interface';
import { PlanFeatureGuard } from '../../automation/guards/plan-feature.guard';
import { MonitorLimitsService } from '../application/monitor-limits.service';
import { MonitorManagementService } from '../application/monitor-management.service';
import { CreateMonitorDto } from './dto/monitor.dto';

// Criar monitor é raro: teto de tentativas baixo.
const STRICT = { default: { limit: 10, ttl: 60_000 } };

/**
 * Rotas do dono sobre os próprios monitores de ofertas. A camada só traduz HTTP: as regras estão em `application/` e
 * `domain/`. O `userId` vem sempre do token; monitor de outro usuário responde 404. Nenhuma resposta traz credencial
 * ou segredo. Docs: docs/MIGRACAO_MONITOR.md.
 */
@ApiTags('monitors')
@UseGuards(PlanFeatureGuard)
@Controller('monitors')
export class MonitorsController {
  constructor(
    private readonly management: MonitorManagementService,
    private readonly limits: MonitorLimitsService,
  ) {}

  @ApiOperation({
    summary: 'Limites do usuário: plano, piso do intervalo anti-banimento, silêncio, bloqueio',
  })
  @Get('limits')
  getLimits(@CurrentUser() user: AuthenticatedUser) {
    return this.limits.getLimits(user.userId);
  }

  @ApiOperation({ summary: 'Lista os monitores do usuário' })
  @Get()
  list(@CurrentUser() user: AuthenticatedUser) {
    return this.management.list(user.userId);
  }

  @ApiOperation({ summary: 'Cria um monitor (valida plano, destino, piso do intervalo e fontes)' })
  @Throttle(STRICT)
  @Post()
  create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateMonitorDto) {
    return this.management.create(user.userId, {
      name: dto.name,
      destinationConnectionId: dto.destinationConnectionId,
      intervalSeconds: dto.intervalSeconds,
      windowStartHour: dto.windowStartHour,
      windowEndHour: dto.windowEndHour,
      minDiscountPct: dto.minDiscountPct ?? 0,
      keywords: dto.keywords ?? [],
      stores: dto.stores ?? [],
      sources: dto.sources,
      acceptedRisk: dto.acceptedRisk,
    });
  }

  @ApiOperation({ summary: 'Detalhe de um monitor do usuário' })
  @Get(':id')
  get(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.management.get(user.userId, id);
  }

  @ApiOperation({
    summary: 'Painel do monitor: contagens das últimas 24 h, motivo de espera e ofertas recentes',
  })
  @Get(':id/dashboard')
  dashboard(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.management.dashboard(user.userId, id);
  }

  @ApiOperation({ summary: 'Pausa o monitor' })
  @HttpCode(HttpStatus.NO_CONTENT)
  @Post(':id/pause')
  pause(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.management.pause(user.userId, id);
  }

  @ApiOperation({
    summary: 'Retoma o monitor (também tira do disjuntor e zera as falhas seguidas)',
  })
  @HttpCode(HttpStatus.NO_CONTENT)
  @Post(':id/resume')
  resume(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.management.resume(user.userId, id);
  }

  @ApiOperation({ summary: 'Apaga o monitor e a fila dele' })
  @HttpCode(HttpStatus.NO_CONTENT)
  @Delete(':id')
  remove(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.management.remove(user.userId, id);
  }
}
