import { ThrottlerStorageRedisService } from '@nest-lab/throttler-storage-redis';
import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerModule } from '@nestjs/throttler';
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
            name: 'default',
            ttl: 60000,
            limit: 5,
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
  ],
  providers: [
    {
      provide: APP_GUARD,
      useClass: JwtAuthGuard,
    },
  ],
})
export class AppModule {}
