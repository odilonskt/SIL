import { Module } from '@nestjs/common';
import { PlanAccessModule } from '../shared/plan-access/plan-access.module';
import { PrismaModule } from '../shared/prisma/prisma.module';
import { AiContentService } from './ai-content.service';
import { ContentTemplatesController } from './content-templates.controller';
import { ContentTemplatesService } from './content-templates.service';

@Module({
  imports: [PrismaModule, PlanAccessModule],
  controllers: [ContentTemplatesController],
  providers: [ContentTemplatesService, AiContentService],
})
export class ContentModule {}
