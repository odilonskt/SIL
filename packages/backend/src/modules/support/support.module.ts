import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module';
import { MailModule } from '../shared/mail/mail.module';
import { PrismaModule } from '../shared/prisma/prisma.module';
import { SupportController } from './support.controller';
import { SupportService } from './support.service';

@Module({
  imports: [PrismaModule, NotificationsModule, MailModule],
  controllers: [SupportController],
  providers: [SupportService],
})
export class SupportModule {}
