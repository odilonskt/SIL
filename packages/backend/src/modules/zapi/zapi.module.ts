import { Module } from '@nestjs/common';
import { PlanFeatureGuard } from '../automation/guards/plan-feature.guard';
import { CryptoModule } from '../shared/crypto/crypto.module';
import { PlanAccessModule } from '../shared/plan-access/plan-access.module';
import { PrismaModule } from '../shared/prisma/prisma.module';
import { RedisModule } from '../shared/redis/redis.module';
import { ZapiAccessService } from './application/zapi-access.service';
import { ZapiConnectionService } from './application/zapi-connection.service';
import { ZapiSendService } from './application/zapi-send.service';
import {
  SendThrottle,
  VerifyCooldown,
  ZapiConnectionRepository,
  ZapiConsentRepository,
  ZapiGateway,
} from './domain/zapi.ports';
import { BaileysGateway } from './infrastructure/baileys.gateway';
import { BaileysSessionManager } from './infrastructure/baileys-session.manager';
import { PrismaZapiConnectionRepository } from './infrastructure/prisma-zapi-connection.repository';
import { PrismaZapiConsentRepository } from './infrastructure/prisma-zapi-consent.repository';
import { RedisSendThrottle } from './infrastructure/redis-send-throttle';
import { RedisVerifyCooldown } from './infrastructure/redis-verify-cooldown';
import { ZapiPolicyProvider } from './infrastructure/zapi-policy.provider';
import { ZapiController } from './presentation/zapi.controller';
import { ZapiPublisher } from './zapi.publisher';

/**
 * WhatsApp em grupos por QR Code (Baileys, não oficial, opt-in). Camadas
 * (docs/ZAPI_WHATSAPP_GRUPOS.md): `domain/` regras puras e portas, `application/` casos de uso, `infrastructure/`
 * adaptadores das portas (Baileys, Redis, Prisma), `presentation/` rotas. Para trocar um adaptador, mude só o `useClass`.
 */
@Module({
  imports: [PrismaModule, PlanAccessModule, CryptoModule, RedisModule],
  controllers: [ZapiController],
  providers: [
    { provide: ZapiGateway, useClass: BaileysGateway },
    BaileysSessionManager,
    { provide: SendThrottle, useClass: RedisSendThrottle },
    { provide: VerifyCooldown, useClass: RedisVerifyCooldown },
    { provide: ZapiConnectionRepository, useClass: PrismaZapiConnectionRepository },
    { provide: ZapiConsentRepository, useClass: PrismaZapiConsentRepository },
    ZapiPolicyProvider,
    ZapiAccessService,
    ZapiConnectionService,
    ZapiSendService,
    ZapiPublisher,
    PlanFeatureGuard,
  ],
  // O monitor de ofertas reutiliza o termo de risco e a política de envio (piso do intervalo), sem duplicá-los.
  exports: [ZapiPublisher, ZapiAccessService, ZapiPolicyProvider],
})
export class ZapiModule {}
