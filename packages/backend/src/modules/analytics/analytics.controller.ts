import { Controller, Get, Param } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Public } from '../auth/decorators/public.decorator';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { AnalyticsService } from './analytics.service';

@ApiTags('analytics')
@Controller('analytics')
export class AnalyticsController {
  constructor(private readonly analyticsService: AnalyticsService) {}

  @Public()
  @Get('dashboard')
  async getDashboardStats() {
    return this.analyticsService.getDashboardStats();
  }

  @Get('affiliate-links')
  getAffiliateLinkAnalytics(@CurrentUser() user: AuthenticatedUser) {
    return this.analyticsService.getAffiliateLinkAnalytics(user.userId);
  }

  @Get('campaigns')
  getCampaignsOverview(@CurrentUser() user: AuthenticatedUser) {
    return this.analyticsService.getCampaignsOverview(user.userId);
  }

  @Get('campaigns/:id')
  getCampaignAnalytics(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    return this.analyticsService.getCampaignAnalytics(user.userId, id);
  }
}
