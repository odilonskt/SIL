import { Module } from '@nestjs/common';
import { PlanAccessModule } from '../shared/plan-access/plan-access.module';
import { PrismaModule } from '../shared/prisma/prisma.module';
import { ChannelListsController } from './channel-lists.controller';
import { ChannelListsService } from './channel-lists.service';

@Module({
  imports: [PrismaModule, PlanAccessModule],
  controllers: [ChannelListsController],
  providers: [ChannelListsService],
  exports: [ChannelListsService],
})
export class ChannelListsModule {}
