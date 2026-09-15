import { ThrottlerStorageRedisService } from '@nest-lab/throttler-storage-redis';
import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AnalyticsModule } from './modules/analytics/analytics.module';
import { AuthModule } from './modules/auth/auth.module';
import { JwtAuthGuard } from './modules/auth/guards/jwt-auth.guard';
import { ApiKeysModule } from './modules/api-keys/api-keys.module';
import { AffiliateLinksModule } from './modules/affiliate-links/affiliate-links.module';
import { AutomationModule } from './modules/automation/automation.module';
import { CampaignsModule } from './modules/campaigns/campaigns.module';
import { CategoriesModule } from './modules/categories/categories.module';
import { ContentModule } from './modules/content/content.module';
import { FeedbackModule } from './modules/feedback/feedback.module';
import { HealthModule } from './modules/health/health.module';
import { LegalModule } from './modules/legal/legal.module';
import { MarketplaceModule } from './modules/marketplace/marketplace.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { PaymentsModule } from './modules/payments/payments.module';
import { ProductsModule } from './modules/products/products.module';
import { SupportModule } from './modules/support/support.module';
import { UsersModule } from './modules/users/users.module';
import { validateEnv } from './config/env.schema';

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
            // isso pra um limite bem mais apertado via @Throttle.
            name: 'default',
            ttl: 60000,
            limit: 120,
          },
          {
            name: 'api-key',
            ttl: 60000,
            limit: 60,
          },
        ],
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
    ProductsModule,
    CategoriesModule,
    FeedbackModule,
    AnalyticsModule,
    AutomationModule,
    ApiKeysModule,
    MarketplaceModule,
    AffiliateLinksModule,
    ContentModule,
    CampaignsModule,
    PaymentsModule,
    HealthModule,
    SupportModule,
    NotificationsModule,
    UsersModule,
    LegalModule,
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
  ],
})
export class AppModule {}
