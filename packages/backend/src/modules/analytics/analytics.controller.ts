import { Controller, Get, Param, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { RolesGuard } from '../auth/guards/roles.guard';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { AnalyticsService } from './analytics.service';

@ApiTags('analytics')
@Controller('analytics')
export class AnalyticsController {
  constructor(private readonly analyticsService: AnalyticsService) {}

  @UseGuards(RolesGuard)
  @Roles('ADMIN', 'ANALYST')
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
  getCampaignAnalytics(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.analyticsService.getCampaignAnalytics(user.userId, id);
  }

  @Get('stats')
  async getUserStats(@CurrentUser() user: AuthenticatedUser) {
    return this.analyticsService.getUserStats(user.userId);
  }

  @Get('clicks-by-marketplace')
  async getClicksByMarketplace(@CurrentUser() user: AuthenticatedUser) {
    return this.analyticsService.getUserClicksByMarketplace(user.userId);
  }

  @Get('clicks-by-category')
  async getClicksByCategory(@CurrentUser() user: AuthenticatedUser) {
    return this.analyticsService.getUserClicksByCategory(user.userId);
  }

  @Get('top-products')
  async getTopProducts(@CurrentUser() user: AuthenticatedUser) {
    return this.analyticsService.getUserTopProducts(user.userId);
  }

  @Get('coupons')
  async getCouponClicks(@CurrentUser() user: AuthenticatedUser) {
    return this.analyticsService.getUserCouponClicks(user.userId);
  }
}
