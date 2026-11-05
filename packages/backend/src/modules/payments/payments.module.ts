import { Module } from '@nestjs/common';
import { MailModule } from '../shared/mail/mail.module';
import { PrismaModule } from '../shared/prisma/prisma.module';
import { ReferralsModule } from '../referrals/referrals.module';
import { PaymentsController } from './payments.controller';
import { PaymentsService } from './payments.service';
import { PaymentProviderRegistry } from './payment-provider.registry';
import { PAYMENT_PROVIDERS } from './payment-provider.tokens';
import { PaymentProvider } from './interfaces/payment-provider.interface';
import { MercadoPagoProvider } from './providers/mercadopago.provider';
import { StripeProvider } from './providers/stripe.provider';

// Único lugar que precisa ser editado ao adicionar um novo provedor de
// pagamento (mesmo padrão de `MARKETPLACE_PROVIDER_CLASSES`).
const PAYMENT_PROVIDER_CLASSES = [MercadoPagoProvider, StripeProvider] as const;

@Module({
  imports: [PrismaModule, ReferralsModule, MailModule],
  controllers: [PaymentsController],
  providers: [
    PaymentsService,
    PaymentProviderRegistry,
    ...PAYMENT_PROVIDER_CLASSES,
    {
      provide: PAYMENT_PROVIDERS,
      useFactory: (...providers: PaymentProvider[]): PaymentProvider[] => providers,
      inject: [...PAYMENT_PROVIDER_CLASSES],
    },
  ],
})
export class PaymentsModule {}
