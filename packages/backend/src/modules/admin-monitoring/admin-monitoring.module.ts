import { Module } from '@nestjs/common';
import { PrismaModule } from '../shared/prisma/prisma.module';
import { RedisModule } from '../shared/redis/redis.module';
import { AdminMonitoringController } from './admin-monitoring.controller';
import { AdminMonitoringService } from './admin-monitoring.service';

@Module({
  imports: [PrismaModule, RedisModule],
  controllers: [AdminMonitoringController],
  providers: [AdminMonitoringService],
})
export class AdminMonitoringModule {}
