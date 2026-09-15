import { Body, Controller, Get, HttpStatus, Post, Query, Res, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { Response } from 'express';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Public } from '../auth/decorators/public.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { RolesGuard } from '../auth/guards/roles.guard';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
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
}
