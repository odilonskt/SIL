import { Module } from '@nestjs/common';
import { AffiliateLinksModule } from '../affiliate-links/affiliate-links.module';
import { AutomationModule } from '../automation/automation.module';
import { ContentModule } from '../content/content.module';
import { MarketplaceModule } from '../marketplace/marketplace.module';
import { PlanAccessModule } from '../shared/plan-access/plan-access.module';
import { PrismaModule } from '../shared/prisma/prisma.module';
import { ComposerController } from './composer.controller';
import { ComposerService } from './composer.service';
import { PublishGuardService } from './publish-guard.service';

@Module({
  imports: [
    PrismaModule,
    PlanAccessModule,
    MarketplaceModule,
    AffiliateLinksModule,
    ContentModule,
    AutomationModule,
  ],
  controllers: [ComposerController],
  providers: [ComposerService, PublishGuardService],
})
export class ComposerModule {}
