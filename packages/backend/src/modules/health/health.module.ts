import { Module } from '@nestjs/common';
import { MailModule } from '../shared/mail/mail.module';
import { PrismaModule } from '../shared/prisma/prisma.module';
import { HealthController } from './health.controller';
import { HealthService } from './health.service';
import { StatusSubscriptionService } from './status-subscription.service';

@Module({
  imports: [PrismaModule, MailModule],
  controllers: [HealthController],
  providers: [HealthService, StatusSubscriptionService],
})
export class HealthModule {}
