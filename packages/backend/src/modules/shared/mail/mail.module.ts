import { BullModule } from '@nestjs/bullmq';
import { Module, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { setRecipientHashKey } from './pii/hash-recipient';
import { QueueModule } from '../queue/queue.module';
import { EmailProvider } from './interfaces/email-provider.interface';
import { EmailProviderRegistry } from './email-provider.registry';
import { EMAIL_PROVIDERS } from './email-provider.tokens';
import { MailService } from './mail.service';
import { SmtpEmailProvider } from './providers/smtp-email.provider';
import { EmailOutboundQueueService } from './queue/email-outbound-queue.service';
import { EmailOutboundProcessor } from './queue/email-outbound.processor';

// Único lugar que precisa ser editado ao adicionar o provedor de e-mail com API oficial que
// a issue #161 vier a decidir (mesmo padrão de `PAYMENT_PROVIDER_CLASSES`/
// `MARKETPLACE_PROVIDER_CLASSES`): acrescentar a classe aqui, sem tocar no registro nem no
// worker. Exportado só para o sanity check de `mail.module.spec.ts`.
export const EMAIL_PROVIDER_CLASSES = [SmtpEmailProvider] as const;

@Module({
  imports: [QueueModule, BullModule.registerQueue({ name: 'email-outbound' })],
  providers: [
    ...EMAIL_PROVIDER_CLASSES,
    {
      provide: EMAIL_PROVIDERS,
      useFactory: (...providers: EmailProvider[]): EmailProvider[] => providers,
      inject: [...EMAIL_PROVIDER_CLASSES],
    },
    EmailProviderRegistry,
    EmailOutboundQueueService,
    EmailOutboundProcessor,
    MailService,
  ],
  exports: [MailService],
})
export class MailModule implements OnModuleInit {
  constructor(private readonly config: ConfigService) {}

  onModuleInit(): void {
    setRecipientHashKey(this.config.get<string>('LOG_PII_HMAC_KEY'));
  }
}
