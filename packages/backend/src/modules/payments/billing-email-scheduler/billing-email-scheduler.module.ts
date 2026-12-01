import { BullModule, InjectQueue } from '@nestjs/bullmq';
import { Module, OnModuleInit } from '@nestjs/common';
import { Queue } from 'bullmq';
import { MailModule } from '../../shared/mail/mail.module';
import { PrismaModule } from '../../shared/prisma/prisma.module';
import { QueueModule } from '../../shared/queue/queue.module';
import { BillingEmailSchedulerProcessor } from './billing-email-scheduler.processor';
import { BillingEmailSchedulerService } from './billing-email-scheduler.service';

// Mesmo padrão de `data-retention.module.ts`: job diário via `upsertJobScheduler`,
// idempotente por id (reiniciar o app só atualiza o agendador existente, nunca duplica).
@Module({
  imports: [
    PrismaModule,
    MailModule,
    QueueModule,
    BullModule.registerQueue({ name: 'billing-subscription-expiry' }),
  ],
  providers: [BillingEmailSchedulerService, BillingEmailSchedulerProcessor],
})
export class BillingEmailSchedulerModule implements OnModuleInit {
  constructor(@InjectQueue('billing-subscription-expiry') private readonly queue: Queue) {}

  async onModuleInit() {
    await this.queue.upsertJobScheduler(
      'billing-subscription-expiry-check-daily',
      { every: 24 * 60 * 60_000 },
      {
        name: 'run',
        opts: { attempts: 3, removeOnComplete: { count: 7 }, removeOnFail: { count: 7 } },
      },
    );
  }
}
