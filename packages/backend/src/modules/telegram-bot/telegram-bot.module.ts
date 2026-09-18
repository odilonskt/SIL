import { Module } from '@nestjs/common';
import { AffiliateLinksModule } from '../affiliate-links/affiliate-links.module';
import { AnalyticsModule } from '../analytics/analytics.module';
import { MailModule } from '../shared/mail/mail.module';
import { PrismaModule } from '../shared/prisma/prisma.module';
import { TelegramApiClient } from './telegram-api.client';
import { TelegramBotController } from './telegram-bot.controller';
import { TelegramBotService } from './telegram-bot.service';

@Module({
  imports: [PrismaModule, MailModule, AffiliateLinksModule, AnalyticsModule],
  controllers: [TelegramBotController],
  providers: [TelegramBotService, TelegramApiClient],
})
export class TelegramBotModule {}
