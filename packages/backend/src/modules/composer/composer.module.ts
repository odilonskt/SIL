import { Module } from '@nestjs/common';
import { AffiliateLinksModule } from '../affiliate-links/affiliate-links.module';
import { ApiKeysModule } from '../api-keys/api-keys.module';
import { PublicPostsController } from './public-posts.controller';
import { PublicPostsService } from './public-posts.service';
import { AutomationModule } from '../automation/automation.module';
import { CanvasModule } from '../canvas/canvas.module';
import { ContentModule } from '../content/content.module';
import { MarketplaceModule } from '../marketplace/marketplace.module';
import { PlanAccessModule } from '../shared/plan-access/plan-access.module';
import { PrismaModule } from '../shared/prisma/prisma.module';
import { ComposerController } from './composer.controller';
import { ComposerService } from './composer.service';

@Module({
  imports: [
    PrismaModule,
    PlanAccessModule,
    MarketplaceModule,
    AffiliateLinksModule,
    ContentModule,
    AutomationModule,
    ApiKeysModule,
    CanvasModule,
  ],
  controllers: [ComposerController, PublicPostsController],
  // PublishGuardService vem do AutomationModule (dono do SalesPost; o post manual usa a mesma cadência, #68).
  providers: [ComposerService, PublicPostsService],
  exports: [ComposerService],
})
export class ComposerModule {}
