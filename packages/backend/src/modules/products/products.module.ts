import { Module } from '@nestjs/common';
import { ApiKeysModule } from '../api-keys/api-keys.module';
import { AuthModule } from '../auth/auth.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { PlanAccessModule } from '../shared/plan-access/plan-access.module';
import { PrismaModule } from '../shared/prisma/prisma.module';
import { RedisModule } from '../shared/redis/redis.module';
import { ProductsController } from './products.controller';
import { ProductsService } from './products.service';
import { PublicProductsController } from './public-products.controller';

// PlanAccessModule: o `ApiKeyGuard` de `PublicProductsController` depende de `PlanAccessService` (assinatura vencida),
// e um guard usado por `@UseGuards` é instanciado neste módulo.
@Module({
  imports: [
    PrismaModule,
    AuthModule,
    ApiKeysModule,
    NotificationsModule,
    RedisModule,
    PlanAccessModule,
  ],
  controllers: [ProductsController, PublicProductsController],
  providers: [ProductsService],
  exports: [ProductsService],
})
export class ProductsModule {}
