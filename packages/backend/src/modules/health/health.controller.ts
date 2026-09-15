import { Body, Controller, Get, HttpStatus, Param, Patch, Post, Query, Res, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { Response } from 'express';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Public } from '../auth/decorators/public.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { RolesGuard } from '../auth/guards/roles.guard';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { CreateIncidentDto } from './dto/create-incident.dto';
import { NotifyStatusDto } from './dto/notify-status.dto';
import { SubscribeStatusDto } from './dto/subscribe-status.dto';
import { HealthService } from './health.service';
import { StatusSubscriptionService } from './status-subscription.service';

@ApiTags('health')
@Controller('status')
export class HealthController {
  constructor(
    private readonly service: HealthService,
    private readonly subscriptionService: StatusSubscriptionService,
  ) {}

  @Public()
  @SkipThrottle()
  @Get()
  async check(@Res({ passthrough: true }) res: Response) {
    const report = await this.service.check();
    res.status(
      report.status === 'ok'
        ? HttpStatus.OK
        : HttpStatus.SERVICE_UNAVAILABLE,
    );
    return report;
  }

  @Public()
  @Post('subscribe')
  subscribe(@Body() dto: SubscribeStatusDto) {
    return this.subscriptionService.subscribe(dto.email);
  }

  @Public()
  @Get('unsubscribe')
  unsubscribe(@Query('token') token: string) {
    return this.subscriptionService.unsubscribe(token);
  }

  @UseGuards(RolesGuard)
  @Roles('ADMIN')
  @Post('notify')
  notify(
    @CurrentUser() admin: AuthenticatedUser,
    @Body() dto: NotifyStatusDto,
  ) {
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
  createIncident(
    @CurrentUser() admin: AuthenticatedUser,
    @Body() dto: CreateIncidentDto,
  ) {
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
  resolveIncident(
    @CurrentUser() admin: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    return this.subscriptionService.resolveIncident(admin.userId, id);
  }
}
