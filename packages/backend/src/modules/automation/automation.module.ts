import { Module } from '@nestjs/common';
import { CryptoModule } from '../shared/crypto/crypto.module';
import { PrismaModule } from '../shared/prisma/prisma.module';
import { PlanAccessModule } from '../shared/plan-access/plan-access.module';
import { PlanFeatureGuard } from './guards/plan-feature.guard';
import { DiscordPublisher } from './publishers/discord.publisher';
import { InstagramPublisher } from './publishers/instagram.publisher';
import { PublisherRegistryService } from './publishers/publisher-registry.service';
import { SaasFeedPublisher } from './publishers/saas-feed.publisher';
import { TelegramPublisher } from './publishers/telegram.publisher';
import { WhatsAppPublisher } from './publishers/whatsapp.publisher';
import { XPublisher } from './publishers/x.publisher';
import { SalesPostsController } from './sales-posts.controller';
import { SalesPostsService } from './sales-posts.service';
import { SocialConnectionsController } from './social-connections.controller';
import { SocialConnectionsService } from './social-connections.service';

@Module({
  imports: [PrismaModule, PlanAccessModule, CryptoModule],
  controllers: [SocialConnectionsController, SalesPostsController],
  providers: [
    SocialConnectionsService,
    SalesPostsService,
    PlanFeatureGuard,
    PublisherRegistryService,
    TelegramPublisher,
    DiscordPublisher,
    WhatsAppPublisher,
    InstagramPublisher,
    SaasFeedPublisher,
    XPublisher,
  ],
  exports: [PublisherRegistryService],
})
export class AutomationModule {}
