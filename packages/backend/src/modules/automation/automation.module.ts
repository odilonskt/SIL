import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { ContentModule } from '../content/content.module';
import { CryptoModule } from '../shared/crypto/crypto.module';
import { PrismaModule } from '../shared/prisma/prisma.module';
import { MarketplaceModule } from '../marketplace/marketplace.module';
import { ZapiModule } from '../zapi/zapi.module';
import { PlanAccessModule } from '../shared/plan-access/plan-access.module';
import { QueueModule } from '../shared/queue/queue.module';
import { AutomationPipelineController } from './automation-pipeline.controller';
import { AutomationPipelineService } from './automation-pipeline.service';
import { ConnectionMonitorController } from './connection-monitor.controller';
import { ConnectionMonitorService } from './connection-monitor.service';
import { PlanFeatureGuard } from './guards/plan-feature.guard';
import { SalesPostDispatchQueueService } from './queue/sales-post-dispatch-queue.service';
import { SalesPostDispatchProcessor } from './queue/sales-post-dispatch.processor';
import { SalesPostSweepProcessor } from './queue/sales-post-sweep.processor';
import { SalesPostSweepService } from './queue/sales-post-sweep.service';
import { DiscordPublisher } from './publishers/discord.publisher';
import { InstagramPublisher } from './publishers/instagram.publisher';
import { LinePublisher } from './publishers/line.publisher';
import { NotionPublisher } from './publishers/notion.publisher';
import { PostizPublisher } from './publishers/postiz.publisher';
import { PublisherRegistryService } from './publishers/publisher-registry.service';
import { SaasFeedPublisher } from './publishers/saas-feed.publisher';
import { TelegramPublisher } from './publishers/telegram.publisher';
import { TikTokShopPublisher } from './publishers/tiktok-shop.publisher';
import { VkPublisher } from './publishers/vk.publisher';
import { WeChatPublisher } from './publishers/wechat.publisher';
import { WeiboPublisher } from './publishers/weibo.publisher';
import { WhatsAppAssistedPublisher } from './publishers/whatsapp-assisted.publisher';
import { WhatsAppPublisher } from './publishers/whatsapp.publisher';
import { XPublisher } from './publishers/x.publisher';
import { SalesPostsController } from './sales-posts.controller';
import { ProductCheckService } from './product-check.service';
import { PublishGuardService } from './publish-guard.service';
import { SalesPostsService } from './sales-posts.service';
import { SocialConnectionsController } from './social-connections.controller';
import { SocialConnectionsService } from './social-connections.service';
import { TikTokShopController } from './tiktok-shop/tiktok-shop.controller';
import { TikTokShopService } from './tiktok-shop/tiktok-shop.service';

@Module({
  imports: [
    PrismaModule,
    PlanAccessModule,
    // Conferência de preço e estoque antes de publicar: MarketplaceProviderRegistry.
    MarketplaceModule,
    CryptoModule,
    // Publisher da Z-API (WhatsApp em grupos, não oficial).
    ZapiModule,
    // Texto final por alvo (aviso, assinatura e limite) montado no envio: PublicationMessageService.
    ContentModule,
    // Conexão Redis do BullMQ vem de shared/queue/queue.module.ts (antes dependia
    // implicitamente de CampaignsModule registrá-la primeiro); ver
    // openspec/changes/unify-email-sending-layer.
    QueueModule,
    BullModule.registerQueue({ name: 'sales-post-dispatch' }, { name: 'sales-post-sweep' }),
  ],
  controllers: [
    SocialConnectionsController,
    ConnectionMonitorController,
    SalesPostsController,
    TikTokShopController,
    AutomationPipelineController,
  ],
  providers: [
    SocialConnectionsService,
    ConnectionMonitorService,
    SalesPostsService,
    PublishGuardService,
    ProductCheckService,
    AutomationPipelineService,
    SalesPostDispatchQueueService,
    SalesPostDispatchProcessor,
    SalesPostSweepService,
    SalesPostSweepProcessor,
    PlanFeatureGuard,
    PublisherRegistryService,
    TelegramPublisher,
    DiscordPublisher,
    WhatsAppPublisher,
    InstagramPublisher,
    SaasFeedPublisher,
    XPublisher,
    TikTokShopPublisher,
    TikTokShopService,
    PostizPublisher,
    WeChatPublisher,
    WeiboPublisher,
    VkPublisher,
    LinePublisher,
    NotionPublisher,
    WhatsAppAssistedPublisher,
  ],
  exports: [
    SocialConnectionsService,
    PublisherRegistryService,
    SalesPostsService,
    SalesPostDispatchQueueService,
    PublishGuardService,
  ],
})
export class AutomationModule {}
