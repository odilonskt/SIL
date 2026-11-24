import { BullModule, InjectQueue } from '@nestjs/bullmq';
import { Logger, Module, OnModuleInit } from '@nestjs/common';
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
  PAYMENT_RECONCILIATION_QUEUE,
  PaymentReconciliationProcessor,
  RECONCILE_JOB,
} from './payment-reconciliation.processor';
import { PaymentReconciliationService } from './payment-reconciliation.service';
import { PaymentsController } from './payments.controller';
import { PaymentsService } from './payments.service';
import { PaymentProviderRegistry } from './payment-provider.registry';
import { PAYMENT_PROVIDERS } from './payment-provider.tokens';
import { PaymentProvider } from './interfaces/payment-provider.interface';
import { MercadoPagoProvider } from './providers/mercadopago.provider';
import { StripeProvider } from './providers/stripe.provider';

// Único lugar que precisa ser editado ao adicionar um novo provedor de
// pagamento (mesmo padrão de `MARKETPLACE_PROVIDER_CLASSES`).
// Varredura de checkouts vencidos: a cada 5 min (o prazo do checkout é de 30 min ou mais).
const EXPIRE_PENDING_INTERVAL_MS = 5 * 60 * 1000;

const PAYMENT_PROVIDER_CLASSES = [MercadoPagoProvider, StripeProvider] as const;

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
  private readonly logger = new Logger(PaymentsModule.name);

  constructor(
    @InjectQueue(PAYMENT_RECONCILIATION_QUEUE) private readonly queue: Queue,
    private readonly config: ConfigService,
  ) {}

  // Idempotente por id: reiniciar o app só atualiza o agendador existente. Sem
  // token do Mercado Pago não há o que reconciliar (o job falharia todo dia); sem
  // Stripe não há checkout com prazo a expirar.
  async onModuleInit() {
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

    if (!this.config.get<string>('MERCADOPAGO_ACCESS_TOKEN')) {
      this.logger.warn('MERCADOPAGO_ACCESS_TOKEN ausente: reconciliação de pagamentos desativada');
      return;
    }
    await this.queue.upsertJobScheduler(
      'payment-reconciliation-daily',
      { pattern: '0 6 * * *' }, // 06:00 UTC (03:00 em Brasília)
      {
        name: RECONCILE_JOB,
        opts: { attempts: 3, removeOnComplete: { count: 7 }, removeOnFail: { count: 7 } },
      },
    );
  }
}
