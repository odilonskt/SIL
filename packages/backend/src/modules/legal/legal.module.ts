import { Module } from '@nestjs/common';
import { MailModule } from '../shared/mail/mail.module';
import { PrismaModule } from '../shared/prisma/prisma.module';
import { LegalController } from './legal.controller';
import { LegalService } from './legal.service';

@Module({
  imports: [PrismaModule, MailModule],
  controllers: [LegalController],
  providers: [LegalService],
})
export class LegalModule {}
