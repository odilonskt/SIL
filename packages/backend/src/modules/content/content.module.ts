import { Module } from '@nestjs/common';
import { RedisModule } from '../shared/redis/redis.module';
import { PlanAccessModule } from '../shared/plan-access/plan-access.module';
import { PrismaModule } from '../shared/prisma/prisma.module';
import { AiContentService } from './ai-content.service';
import { ChannelSignatureController } from './channel-signature.controller';
import { ChannelSignatureService } from './channel-signature.service';
import { ContentPreviewService } from './content-preview.service';
import { ContentTemplatesController } from './content-templates.controller';
import { ContentTemplatesService } from './content-templates.service';
import { DeterministicCopyController } from './deterministic-copy.controller';
import { DeterministicCopyService } from './deterministic-copy.service';
import { PublicationMessageService } from './publication-message.service';

@Module({
  imports: [PrismaModule, PlanAccessModule, RedisModule],
  controllers: [
    ContentTemplatesController,
    ChannelSignatureController,
    DeterministicCopyController,
  ],
  providers: [
    ContentTemplatesService,
    AiContentService,
    ChannelSignatureService,
    ContentPreviewService,
    DeterministicCopyService,
    PublicationMessageService,
  ],
  exports: [
    AiContentService,
    ContentTemplatesService,
    ChannelSignatureService,
    PublicationMessageService,
  ],
})
export class ContentModule {}
