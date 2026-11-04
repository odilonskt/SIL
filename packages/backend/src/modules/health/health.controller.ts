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
import { ApiTags } from '@nestjs/swagger';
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

@ApiTags('health')
@Controller('status')
export class HealthController {
  constructor(
    private readonly service: HealthService,
    private readonly subscriptionService: StatusSubscriptionService,
  ) {}

  // @SkipThrottle() sozinho (equivale a {default:true}) só pula o throttler
  // "default" — o ThrottlerGuard global confere TODOS os throttlers
  // cadastrados (inclusive "api-key") em toda rota, então sem listar
  // "api-key" aqui também o health check ficava sujeito a ele e quebrava
  // (em vez de só limitar) se o Redis estivesse fora do ar.
  @Public()
  @SkipThrottle({ default: true, 'api-key': true })
  @Get()
  async check(@Res({ passthrough: true }) res: Response) {
    const report = await this.service.check();
    res.status(report.status === 'ok' ? HttpStatus.OK : HttpStatus.SERVICE_UNAVAILABLE);
    return report;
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
