import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { AffiliateLinksModule } from '../affiliate-links/affiliate-links.module';
import { AutomationModule } from '../automation/automation.module';
import { CryptoModule } from '../shared/crypto/crypto.module';
import { PlanAccessModule } from '../shared/plan-access/plan-access.module';
import { PrismaModule } from '../shared/prisma/prisma.module';
import { CampaignsController } from './campaigns.controller';
import { CampaignsService } from './campaigns.service';
import { CampaignQueueService } from './queue/campaign-queue.service';
import { CampaignRunProcessor } from './queue/campaign-run.processor';

@Module({
  imports: [
    PrismaModule,
    PlanAccessModule,
    AutomationModule,
    AffiliateLinksModule,
    CryptoModule,
    BullModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        connection: {
          url:
            configService.get<string>('REDIS_URL') ||
            'redis://localhost:6379',
          // Exigido pelo BullMQ para workers.
          maxRetriesPerRequest: null,
        },
      }),
    }),
    BullModule.registerQueue({ name: 'campaign-runs' }),
  ],
  controllers: [CampaignsController],
  providers: [CampaignsService, CampaignQueueService, CampaignRunProcessor],
})
export class CampaignsModule {}
