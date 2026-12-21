import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiCreatedResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { SkipThrottle, Throttle } from '@nestjs/throttler';
import { Response } from 'express';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Public } from '../auth/decorators/public.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { RolesGuard } from '../auth/guards/roles.guard';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { ConfirmStatusDto } from './dto/confirm-status.dto';
import { CreateIncidentDto } from './dto/create-incident.dto';
import { NotifyStatusDto } from './dto/notify-status.dto';
import { SubscribeStatusDto } from './dto/subscribe-status.dto';
import { UnsubscribeStatusDto } from './dto/unsubscribe-status.dto';
import { HealthService } from './health.service';
import { StatusSubscriptionService } from './status-subscription.service';

const STATUS_LIMIT_PER_MINUTE = 120;

@ApiTags('health')
@Controller('status')
export class HealthController {
  constructor(
    private readonly service: HealthService,
    private readonly subscriptionService: StatusSubscriptionService,
  ) {}

  // Público, mas com limite por IP nos DOIS throttlers ("default" e "api-key": o ThrottlerGuard
  // global confere todos os cadastrados em toda rota). 120/min é folgado para o healthcheck do
  // Docker (30 s) e monitores externos, e o resultado ainda é cacheado em HealthService (5 s).
  @Public()
  @Throttle({
    default: { limit: STATUS_LIMIT_PER_MINUTE, ttl: 60000 },
    'api-key': { limit: STATUS_LIMIT_PER_MINUTE, ttl: 60000 },
  })
  @Get()
  async check(@Res({ passthrough: true }) res: Response) {
    const report = await this.service.check();
    res.status(report.status === 'ok' ? HttpStatus.OK : HttpStatus.SERVICE_UNAVAILABLE);
    return report;
  }

  // Liveness do ALB: só prova que o processo atende. Sem banco nem Redis (o ALB com 1 tarefa derrubaria a API
  // inteira por uma queda de dependência; quem mede dependência é /status). Fora do limite nos DOIS throttlers.
  @Public()
  @SkipThrottle({ default: true, 'api-key': true })
  @Get('live')
  live() {
    return { status: 'ok' };
  }

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @Post('subscribe')
  subscribe(@Body() dto: SubscribeStatusDto) {
    return this.subscriptionService.subscribe(dto.email);
  }

  @Public()
  @HttpCode(HttpStatus.OK)
  @Post('confirm')
  confirm(@Body() dto: ConfirmStatusDto) {
    return this.subscriptionService.confirm(dto.token);
  }

  @Public()
  @HttpCode(HttpStatus.OK)
  @Post('unsubscribe')
  unsubscribe(@Body() dto: UnsubscribeStatusDto) {
    return this.subscriptionService.unsubscribe(dto.token);
  }

  // Links de e-mails antigos: só redireciona (scanners de e-mail fazem GET); destino vem de FRONTEND_URL.
  @Public()
  @Get('unsubscribe')
  unsubscribeRedirect(@Query('token') token: unknown, @Res() res: Response) {
    if (typeof token !== 'string' || !token) {
      throw new BadRequestException('Token de cancelamento inválido');
    }
    return res.redirect(HttpStatus.FOUND, this.subscriptionService.unsubscribeUrl(token));
  }

  @UseGuards(RolesGuard)
  @Roles('ADMIN')
  @ApiOperation({ summary: 'Avisa por e-mail os inscritos confirmados do status (ADMIN)' })
  @ApiCreatedResponse({
    description:
      'Resumo do aviso. Um e-mail que não entra na fila não interrompe os demais e conta em `failed`.',
    schema: {
      type: 'object',
      properties: {
        notified: { type: 'integer', description: 'Inscritos cujo e-mail entrou na fila' },
        failed: { type: 'integer', description: 'Inscritos cujo e-mail não entrou na fila' },
      },
    },
  })
  @Post('notify')
  notify(@CurrentUser() admin: AuthenticatedUser, @Body() dto: NotifyStatusDto) {
    return this.subscriptionService.notifySubscribers(admin.userId, dto.message);
  }

  @Public()
  @Get('incidents')
  listIncidents() {
    return this.subscriptionService.listIncidents();
  }

  @UseGuards(RolesGuard)
  @Roles('ADMIN')
  @ApiOperation({ summary: 'Publica um incidente e avisa os inscritos confirmados (ADMIN)' })
  @ApiCreatedResponse({
    description:
      'O incidente criado, com o resumo do aviso em `notification`. Falha ao avisar os inscritos não desfaz o incidente: `notification.aborted` fica `true` e o aviso pode ser reenviado por `POST /status/notify`.',
    schema: {
      type: 'object',
      properties: {
        id: { type: 'string' },
        title: { type: 'string' },
        message: { type: 'string' },
        severity: { type: 'string', enum: ['INFO', 'MINOR', 'MAJOR'] },
        notification: {
          type: 'object',
          properties: {
            notified: { type: 'integer' },
            failed: { type: 'integer' },
            aborted: { type: 'boolean' },
          },
        },
      },
    },
  })
  @Post('incidents')
  createIncident(@CurrentUser() admin: AuthenticatedUser, @Body() dto: CreateIncidentDto) {
    return this.subscriptionService.createIncident(
      admin.userId,
      dto.title,
      dto.message,
      dto.severity,
    );
  }

  @UseGuards(RolesGuard)
  @Roles('ADMIN')
  @Patch('incidents/:id/resolve')
  resolveIncident(@CurrentUser() admin: AuthenticatedUser, @Param('id') id: string) {
    return this.subscriptionService.resolveIncident(admin.userId, id);
  }
}
