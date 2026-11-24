import { Module } from '@nestjs/common';
import { PlanAccessModule } from '../shared/plan-access/plan-access.module';
import { PrismaModule } from '../shared/prisma/prisma.module';
import { BotTemplatesService } from './application/bot-templates.service';
import { AdminBotTemplatesController, BotTemplatesController } from './bot-templates.controller';

@Module({
  imports: [PrismaModule, PlanAccessModule],
  controllers: [BotTemplatesController, AdminBotTemplatesController],
  providers: [BotTemplatesService],
})
export class BotTemplatesModule {}
