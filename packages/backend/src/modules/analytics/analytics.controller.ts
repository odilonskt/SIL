import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { RolesGuard } from '../auth/guards/roles.guard';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { AnalyticsService } from './analytics.service';
import { BotAnalyticsService } from './bot-analytics.service';
import { ChannelAnalyticsService } from './channel-analytics.service';
import { ChannelPerformanceService } from './channel-performance.service';
import { ChannelAnalyticsQueryDto } from './dto/channel-analytics-query.dto';
import {
  ChannelPerformanceQueryDto,
  DEFAULT_PERFORMANCE_DAYS,
} from './dto/channel-performance-query.dto';

@ApiTags('analytics')
@Controller('analytics')
export class AnalyticsController {
  constructor(
    private readonly analyticsService: AnalyticsService,
    private readonly channelAnalytics: ChannelAnalyticsService,
    private readonly channelPerformance: ChannelPerformanceService,
    private readonly botAnalytics: BotAnalyticsService,
  ) {}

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
  async getUserStats(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ChannelPerformanceQueryDto,
  ) {
    return this.analyticsService.getUserStats(user.userId, query.days);
  }

  @Get('clicks-by-marketplace')
  async getClicksByMarketplace(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ChannelPerformanceQueryDto,
  ) {
    return this.analyticsService.getUserClicksByMarketplace(user.userId, query.days);
  }

  @Get('clicks-by-category')
  async getClicksByCategory(@CurrentUser() user: AuthenticatedUser) {
    return this.analyticsService.getUserClicksByCategory(user.userId);
  }

  @Get('top-products')
  async getTopProducts(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ChannelPerformanceQueryDto,
  ) {
    return this.analyticsService.getUserTopProducts(user.userId, undefined, query.days);
  }

  @Get('coupons')
  async getCouponClicks(@CurrentUser() user: AuthenticatedUser) {
    return this.analyticsService.getUserCouponClicks(user.userId);
  }

  @Get('channels')
  getChannels(@CurrentUser() user: AuthenticatedUser, @Query() query: ChannelAnalyticsQueryDto) {
    return this.channelAnalytics.getChannels(user.userId, query.period ?? 'weekly');
  }

  @Get('audience')
  getAudience(@CurrentUser() user: AuthenticatedUser, @Query() query: ChannelAnalyticsQueryDto) {
    return this.channelAnalytics.getAudience(user.userId, query.period ?? 'weekly');
  }

  @Get('correlations')
  getCorrelations(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ChannelAnalyticsQueryDto,
  ) {
    return this.channelAnalytics.getCorrelations(user.userId, query.period ?? 'weekly');
  }

  @Get('bots')
  getBots(@CurrentUser() user: AuthenticatedUser, @Query() query: ChannelAnalyticsQueryDto) {
    return this.botAnalytics.getBots(user.userId, query.period ?? 'weekly');
  }

  @Get('bots/:id')
  getBot(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Query() query: ChannelAnalyticsQueryDto,
  ) {
    return this.botAnalytics.getBot(user.userId, id, query.period ?? 'weekly');
  }

  @Get('channel-performance')
  getChannelPerformance(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ChannelPerformanceQueryDto,
  ) {
    return this.channelPerformance.getChannelPerformance(
      user.userId,
      query.days ?? DEFAULT_PERFORMANCE_DAYS,
    );
  }
}
