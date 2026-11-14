import { Module } from '@nestjs/common';
import { AffiliateLinksModule } from '../affiliate-links/affiliate-links.module';
import { AnalyticsModule } from '../analytics/analytics.module';
import { AutomationModule } from '../automation/automation.module';
import { CategoriesModule } from '../categories/categories.module';
import { ProductsModule } from '../products/products.module';
import { MailModule } from '../shared/mail/mail.module';
import { PlanAccessModule } from '../shared/plan-access/plan-access.module';
import { PrismaModule } from '../shared/prisma/prisma.module';
import { RedisModule } from '../shared/redis/redis.module';
import { TelegramApiClient } from './telegram-api.client';
import { TelegramBotController } from './telegram-bot.controller';
import { TelegramBotService } from './telegram-bot.service';
import { TelegramGroupSettingsService } from './telegram-group-settings.service';
import { TelegramProductWizardService } from './telegram-product-wizard.service';

@Module({
  imports: [
    PrismaModule,
    RedisModule,
    MailModule,
    PlanAccessModule,
    AffiliateLinksModule,
    AnalyticsModule,
    ProductsModule,
    CategoriesModule,
    AutomationModule,
  ],
  controllers: [TelegramBotController],
  providers: [
    TelegramBotService,
    TelegramApiClient,
    TelegramProductWizardService,
    TelegramGroupSettingsService,
  ],
})
export class TelegramBotModule {}
