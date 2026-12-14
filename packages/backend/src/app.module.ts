import { ThrottlerStorageRedisService } from '@nest-lab/throttler-storage-redis';
import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { ReferralsModule } from './modules/referrals/referrals.module';
import { ActivityModule } from './modules/activity/activity.module';
import { AnalyticsModule } from './modules/analytics/analytics.module';
import { AuthModule } from './modules/auth/auth.module';
import { CanvasModule } from './modules/canvas/canvas.module';
import { JwtAuthGuard } from './modules/auth/guards/jwt-auth.guard';
import { ApiKeysModule } from './modules/api-keys/api-keys.module';
import { AffiliateLinksModule } from './modules/affiliate-links/affiliate-links.module';
import { AutomationModule } from './modules/automation/automation.module';
import { OfferMonitorModule } from './modules/offer-monitor/offer-monitor.module';
import { BillingEmailSchedulerModule } from './modules/payments/billing-email-scheduler/billing-email-scheduler.module';
import { ChatbotModule } from './modules/chatbot/chatbot.module';
import { CampaignsModule } from './modules/campaigns/campaigns.module';
import { AdminMonitoringModule } from './modules/admin-monitoring/admin-monitoring.module';
import { BotTemplatesModule } from './modules/bot-templates/bot-templates.module';
import { CategoriesModule } from './modules/categories/categories.module';
import { ChannelListsModule } from './modules/channel-lists/channel-lists.module';
import { ComposerModule } from './modules/composer/composer.module';
import { ContentModule } from './modules/content/content.module';
import { DataRetentionModule } from './modules/data-retention/data-retention.module';
import { DiscordBotModule } from './modules/discord-bot/discord-bot.module';
import { FeedbackModule } from './modules/feedback/feedback.module';
import { HealthModule } from './modules/health/health.module';
import { LegalModule } from './modules/legal/legal.module';
import { MarketplaceModule } from './modules/marketplace/marketplace.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { PaymentsModule } from './modules/payments/payments.module';
import { CouponsModule } from './modules/coupons/coupons.module';
import { ProductsModule } from './modules/products/products.module';
import { SocialConnectionsModule } from './modules/social-connections/social-connections.module';
import { globalExceptionFilterProviders } from './modules/shared/filters/global-exception.filter';
import { SupportModule } from './modules/support/support.module';
import { TelegramBotModule } from './modules/telegram-bot/telegram-bot.module';
import { UsersModule } from './modules/users/users.module';
import { AdminModule } from './modules/admin/admin.module';
import { validateEnv } from './config/env.schema';
import { THROTTLER_ERROR_MESSAGE } from './config/throttler-message';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validate: validateEnv,
    }),
    ThrottlerModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        throttlers: [
          {
            // Teto geral por IP pra toda a API — antes só as 5 rotas de
            // auth (login/registro/etc.) tinham qualquer limite; o resto
            // (produtos, feedback, campanhas, links de afiliado...) não
            // tinha rate limiting nenhum. 120/min por IP é folgado o
            // bastante pra uso normal do SPA, mas barra scraping/brute
            // force/DoS automatizado. Rotas sensíveis (auth) sobrescrevem
            // isso pra um limite bem mais apertado via @Throttle. Nota: o
            // throttler 'api-key' abaixo também é conferido em toda rota
            // por padrão (não só onde é usado de propósito), então o teto
            // efetivo real da maioria das rotas é o menor dos dois (60/min,
            // ver comentário abaixo) — não 120/min isoladamente.
            name: 'default',
            ttl: 60000,
            limit: 120,
          },
          {
            // Usado hoje só pelo endpoint de API pública (limite por chave,
            // não por IP, via ApiKeyThrottlerGuard). Atenção: por ser um
            // throttler nomeado registrado aqui, o ThrottlerGuard global
            // confere ele em TODA rota, não só nessa - qualquer rota que
            // precise ficar isenta de rate limiting (webhooks, health check)
            // precisa de @SkipThrottle({ default: true, 'api-key': true }),
            // nunca só {default: true}, senão continua limitada por este
            // aqui também (e o teto efetivo real do resto da API acaba
            // sendo 60/min por IP, o menor dos dois, não 120/min).
            name: 'api-key',
            ttl: 60000,
            limit: 60,
          },
        ],
        // Texto do 429 em português, sem o nome da exceção (#967). Vale para o guard global e
        // para quem estende o ThrottlerGuard (ex.: ApiKeyThrottlerGuard).
        errorMessage: THROTTLER_ERROR_MESSAGE,
        // Redis compartilhado entre instâncias: sem isso, o limite por IP
        // reseta a zero a cada deploy/restart e não é o mesmo entre réplicas.
        // maxRetriesPerRequest baixo + enableOfflineQueue desligado: se o
        // Redis cair, a requisição falha rápido em vez de ficar pendurada
        // esperando reconexão pra sempre.
        storage: new ThrottlerStorageRedisService(
          configService.get<string>('REDIS_URL') || 'redis://localhost:6379',
          {
            maxRetriesPerRequest: 1,
            connectTimeout: 2000,
            enableOfflineQueue: false,
          },
        ),
      }),
    }),
    AuthModule,
    CanvasModule,
    ProductsModule,
    CouponsModule,
    CategoriesModule,
    FeedbackModule,
    AnalyticsModule,
    AutomationModule,
    OfferMonitorModule,
    ApiKeysModule,
    MarketplaceModule,
    AffiliateLinksModule,
    ContentModule,
    ChannelListsModule,
    ComposerModule,
    CampaignsModule,
    BotTemplatesModule,
    AdminMonitoringModule,
    PaymentsModule,
    BillingEmailSchedulerModule,
    HealthModule,
    SupportModule,
    NotificationsModule,
    UsersModule,
    AdminModule,
    LegalModule,
    TelegramBotModule,
    DiscordBotModule,
    ActivityModule,
    SocialConnectionsModule,
    ReferralsModule,
    DataRetentionModule,
    ChatbotModule,
  ],
  providers: [
    {
      provide: APP_GUARD,
      useClass: JwtAuthGuard,
    },
    // Rate limiting por IP em toda a API (Redis-backed, ver ThrottlerModule
    // acima) — roda além do JwtAuthGuard, não no lugar dele.
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
    // Filtro de exceções global: P2002->409, P2003->400, P2025->404, HttpException
    // preservada, resto -> 500 genérico (ver shared/filters/global-exception.filter.ts).
    ...globalExceptionFilterProviders,
  ],
})
export class AppModule {}
