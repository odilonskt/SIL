import { Module } from '@nestjs/common';
import { MailModule } from '../shared/mail/mail.module';
import { PrismaModule } from '../shared/prisma/prisma.module';
import { RedisModule } from '../shared/redis/redis.module';
import { HealthController } from './health.controller';
import { HealthService } from './health.service';
import { StatusSubscriptionService } from './status-subscription.service';

@Module({
  imports: [PrismaModule, MailModule, RedisModule],
  controllers: [HealthController],
  providers: [HealthService, StatusSubscriptionService],
})
export class HealthModule {}
