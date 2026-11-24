import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { AuthenticatedUser } from '../../auth/interfaces/authenticated-user.interface';
import { PlanFeatureGuard } from '../../automation/guards/plan-feature.guard';
import { MonitorLimitsService } from '../application/monitor-limits.service';
import { MonitorManagementService } from '../application/monitor-management.service';
import { WebhookEndpointService } from '../application/webhook-endpoint.service';
import { CreateMonitorDto } from './dto/monitor.dto';

// Criar monitor e girar o segredo do webhook são raros: teto de tentativas baixo.
const STRICT = { default: { limit: 10, ttl: 60_000 } };

/**
 * Rotas do dono sobre os próprios monitores de ofertas. A camada só traduz HTTP: as regras estão em `application/` e
 * `domain/`. O `userId` vem sempre do token; monitor de outro usuário responde 404. Nenhuma resposta traz credencial
 * ou segredo (exceto o segredo do webhook, uma única vez, na criação/rotação). Docs: docs/MIGRACAO_MONITOR.md.
 */
@ApiTags('monitors')
@UseGuards(PlanFeatureGuard)
@Controller('monitors')
export class MonitorsController {
  constructor(
    private readonly management: MonitorManagementService,
    private readonly limits: MonitorLimitsService,
    private readonly webhook: WebhookEndpointService,
  ) {}

  @ApiOperation({
    summary: 'Limites do usuário: plano, piso do intervalo anti-banimento, silêncio, bloqueio',
  })
  @Get('limits')
  getLimits(@CurrentUser() user: AuthenticatedUser) {
    return this.limits.getLimits(user.userId);
  }

  @ApiOperation({ summary: 'Estado do endpoint de webhook do Omni (sem o segredo)' })
  @Get('webhook')
  webhookStatus(@CurrentUser() user: AuthenticatedUser) {
    return this.webhook.getStatus(user.userId);
  }

  @ApiOperation({
    summary: 'Cria o endpoint de webhook do Omni ou troca o segredo; o segredo só aparece aqui',
  })
  @Throttle(STRICT)
  @Post('webhook')
  createWebhook(@CurrentUser() user: AuthenticatedUser) {
    return this.webhook.createOrRotate(user.userId);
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
