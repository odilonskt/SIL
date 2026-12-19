import { BullModule, InjectQueue } from '@nestjs/bullmq';
import { Module, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Queue } from 'bullmq';
import { MailModule } from '../shared/mail/mail.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { PrismaModule } from '../shared/prisma/prisma.module';
import { ReferralsModule } from '../referrals/referrals.module';
import { RedisModule } from '../shared/redis/redis.module';
import { PlanAccessModule } from '../shared/plan-access/plan-access.module';
import {
  EXPIRE_PENDING_JOB,
  EXPIRE_SUBSCRIPTIONS_JOB,
  PAYMENT_RECONCILIATION_QUEUE,
  PaymentReconciliationProcessor,
} from './payment-reconciliation.processor';
import { PaymentReconciliationService } from './payment-reconciliation.service';
import { PaymentsController } from './payments.controller';
import { PaymentsService } from './payments.service';
import { PaymentProviderRegistry } from './payment-provider.registry';
import { PAYMENT_PROVIDERS } from './payment-provider.tokens';
import { PaymentProvider } from './interfaces/payment-provider.interface';
import { StripeProvider } from './providers/stripe.provider';

// Único lugar que precisa ser editado ao adicionar um novo provedor de
// pagamento (mesmo padrão de `MARKETPLACE_PROVIDER_CLASSES`).
// Varredura de checkouts vencidos: a cada 5 min (o prazo do checkout é de 30 min ou mais).
const EXPIRE_PENDING_INTERVAL_MS = 5 * 60 * 1000;
// Assinatura vencida (paga ou do teste grátis do cadastro) volta ao FREE a cada 5 min, com ou sem Stripe (BR-PAY-011).
const EXPIRE_SUBSCRIPTIONS_INTERVAL_MS = 5 * 60 * 1000;

const PAYMENT_PROVIDER_CLASSES = [StripeProvider] as const;

@Module({
  imports: [
    PrismaModule,
    ReferralsModule,
    RedisModule,
    PlanAccessModule,
    NotificationsModule,
    MailModule,
    // A conexão BullMQ é global (shared/queue/queue.module.ts).
    BullModule.registerQueue({ name: PAYMENT_RECONCILIATION_QUEUE }),
  ],
  controllers: [PaymentsController],
  providers: [
    PaymentsService,
    PaymentReconciliationService,
    PaymentReconciliationProcessor,
    PaymentProviderRegistry,
    ...PAYMENT_PROVIDER_CLASSES,
    {
      provide: PAYMENT_PROVIDERS,
      useFactory: (...providers: PaymentProvider[]): PaymentProvider[] => providers,
      inject: [...PAYMENT_PROVIDER_CLASSES],
    },
  ],
})
export class PaymentsModule implements OnModuleInit {
  constructor(
    @InjectQueue(PAYMENT_RECONCILIATION_QUEUE) private readonly queue: Queue,
    private readonly config: ConfigService,
  ) {}

  // Idempotente por id: reiniciar o app só atualiza o agendador existente. Sem Stripe não há checkout com prazo a
  // expirar. O agendador diário de reconciliação do Mercado Pago é removido (o Redis guarda agendadores antigos).
  async onModuleInit() {
    await this.queue.removeJobScheduler('payment-reconciliation-daily');
    // Sem Stripe ainda há assinatura que vence: o teste grátis do cadastro (BR-PAY-022).
    await this.queue.upsertJobScheduler(
      'subscription-expire',
      { every: EXPIRE_SUBSCRIPTIONS_INTERVAL_MS },
      {
        name: EXPIRE_SUBSCRIPTIONS_JOB,
        opts: { attempts: 3, removeOnComplete: { count: 5 }, removeOnFail: { count: 5 } },
      },
    );
    if (this.config.get<string>('STRIPE_SECRET_KEY')) {
      await this.queue.upsertJobScheduler(
        'payment-expire-pending',
        { every: EXPIRE_PENDING_INTERVAL_MS },
        {
          name: EXPIRE_PENDING_JOB,
          opts: { attempts: 3, removeOnComplete: { count: 5 }, removeOnFail: { count: 5 } },
        },
      );
    }
  }
}
