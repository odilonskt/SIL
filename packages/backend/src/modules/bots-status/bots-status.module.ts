import { Module } from '@nestjs/common';
import { PlanAccessModule } from '../shared/plan-access/plan-access.module';
import { PrismaModule } from '../shared/prisma/prisma.module';
import { BotsStatusController } from './bots-status.controller';
import { BotsStatusService } from './bots-status.service';

@Module({
  imports: [PrismaModule, PlanAccessModule],
  controllers: [BotsStatusController],
  providers: [BotsStatusService],
})
export class BotsStatusModule {}
