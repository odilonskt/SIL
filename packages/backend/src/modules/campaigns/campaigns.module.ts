import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { AffiliateLinksModule } from '../affiliate-links/affiliate-links.module';
import { AutomationModule } from '../automation/automation.module';
import { ContentModule } from '../content/content.module';
import { CryptoModule } from '../shared/crypto/crypto.module';
import { PlanAccessModule } from '../shared/plan-access/plan-access.module';
import { PrismaModule } from '../shared/prisma/prisma.module';
import { QueueModule } from '../shared/queue/queue.module';
import { RedisModule } from '../shared/redis/redis.module';
import { CampaignsController } from './campaigns.controller';
import { CampaignsService } from './campaigns.service';
import { CampaignQueueService } from './queue/campaign-queue.service';
import { CampaignRunProcessor } from './queue/campaign-run.processor';
import { CampaignSchedulerReconciler } from './queue/campaign-scheduler.reconciler';

@Module({
  imports: [
    PrismaModule,
    PlanAccessModule,
    AutomationModule,
    AffiliateLinksModule,
    // Texto final do post (aviso, assinatura, limite): PublicationMessageService.
    ContentModule,
    CryptoModule,
    RedisModule,
    // Conexão Redis do BullMQ extraída para shared/queue/queue.module.ts (reaproveitada
    // também por AutomationModule e MailModule); ver openspec/changes/unify-email-sending-layer.
    QueueModule,
    BullModule.registerQueue({ name: 'campaign-runs' }),
  ],
  controllers: [CampaignsController],
  providers: [
    CampaignsService,
    CampaignQueueService,
    CampaignRunProcessor,
    CampaignSchedulerReconciler,
  ],
})
export class CampaignsModule {}
