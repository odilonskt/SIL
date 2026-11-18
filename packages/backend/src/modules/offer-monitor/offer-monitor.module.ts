import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { AffiliateLinksModule } from '../affiliate-links/affiliate-links.module';
import { AutomationModule } from '../automation/automation.module';
import { PlanFeatureGuard } from '../automation/guards/plan-feature.guard';
import { MarketplaceModule } from '../marketplace/marketplace.module';
import { CryptoModule } from '../shared/crypto/crypto.module';
import { PlanAccessModule } from '../shared/plan-access/plan-access.module';
import { PrismaModule } from '../shared/prisma/prisma.module';
import { RedisModule } from '../shared/redis/redis.module';
import { ZapiModule } from '../zapi/zapi.module';
import { AbuseGuardService } from './application/abuse-guard.service';
import { GroupWebhookService } from './application/group-webhook.service';
import { MonitorLimitsService } from './application/monitor-limits.service';
import { MonitorManagementService } from './application/monitor-management.service';
import { MonitorTickService } from './application/monitor-tick.service';
import { OfferIntakeService } from './application/offer-intake.service';
import { OfferMaintenanceService } from './application/offer-maintenance.service';
import { OfferPublishingService } from './application/offer-publishing.service';
import { PageScanService } from './application/page-scan.service';
import { WebhookEndpointService } from './application/webhook-endpoint.service';
import {
  AbuseLedger,
  AffiliateLinkGateway,
  ConnectionGateway,
  DeliveryLedger,
  IngestLimiter,
  ListingFetcher,
  MonitorAudit,
  MonitorPolicySource,
  MonitorRepository,
  OfferFactsGateway,
  OfferPublisher,
  OfferRepository,
  PlanLimitsGateway,
  RiskConsent,
  ScanHostGate,
  ShortLinkResolver,
  StoreLinkFilter,
  WebhookEndpointRepository,
} from './domain/monitor.ports';
import { AffiliateLinksGateway } from './infrastructure/affiliate-links.gateway';
import { EnvMonitorPolicySource } from './infrastructure/env-monitor-policy.source';
import { HttpListingFetcher } from './infrastructure/http-listing.fetcher';
import { HttpShortLinkResolver } from './infrastructure/http-short-link.resolver';
import {
  OFFER_MONITOR_QUEUE,
  OfferMonitorProcessor,
  OfferMonitorScheduler,
} from './infrastructure/offer-monitor.scheduler';
import { PlanAccessLimitsGateway } from './infrastructure/plan-access-limits.gateway';
import { PrismaConnectionGateway } from './infrastructure/prisma-connection.gateway';
import { PrismaMonitorAudit } from './infrastructure/prisma-monitor-audit';
import { PrismaMonitorRepository } from './infrastructure/prisma-monitor.repository';
import { PrismaOfferRepository } from './infrastructure/prisma-offer.repository';
import { PrismaWebhookEndpointRepository } from './infrastructure/prisma-webhook-endpoint.repository';
import { ProviderOfferFactsGateway } from './infrastructure/provider-offer-facts.gateway';
import { ProviderStoreLinkFilter } from './infrastructure/provider-store-link.filter';
import {
  RedisAbuseLedger,
  RedisDeliveryLedger,
  RedisIngestLimiter,
  RedisScanHostGate,
} from './infrastructure/redis-ledgers';
import { SalesPostOfferPublisher } from './infrastructure/sales-post-offer.publisher';
import { ZapiRiskConsent } from './infrastructure/zapi-risk.consent';
import { MonitorWebhookController } from './presentation/monitor-webhook.controller';
import { MonitorsController } from './presentation/monitors.controller';

/**
 * Monitor de ofertas (change `add-offer-monitor`): lê grupos de WhatsApp (webhook do Omni) e páginas de listagem,
 * enfileira ofertas e as publica pelo fluxo normal de posts, sempre dentro dos limites anti-banimento. Camadas, como o
 * módulo `zapi`: `domain/` regras puras e portas, `application/` casos de uso, `infrastructure/` adaptadores das
 * portas (Prisma, Redis, HTTP, providers), `presentation/` rotas. Para trocar um adaptador (Omni por outro provedor, o
 * scanner por busca oficial de ofertas), mude só o `useClass`. Ver docs/MIGRACAO_MONITOR.md.
 */
@Module({
  imports: [
    PrismaModule,
    PlanAccessModule,
    CryptoModule,
    RedisModule,
    MarketplaceModule,
    AffiliateLinksModule,
    AutomationModule,
    ZapiModule,
    BullModule.registerQueue({ name: OFFER_MONITOR_QUEUE }),
  ],
  controllers: [MonitorsController, MonitorWebhookController],
  providers: [
    { provide: MonitorRepository, useClass: PrismaMonitorRepository },
    { provide: OfferRepository, useClass: PrismaOfferRepository },
    { provide: WebhookEndpointRepository, useClass: PrismaWebhookEndpointRepository },
    { provide: ConnectionGateway, useClass: PrismaConnectionGateway },
    { provide: MonitorAudit, useClass: PrismaMonitorAudit },
    { provide: MonitorPolicySource, useClass: EnvMonitorPolicySource },
    { provide: PlanLimitsGateway, useClass: PlanAccessLimitsGateway },
    { provide: RiskConsent, useClass: ZapiRiskConsent },
    { provide: DeliveryLedger, useClass: RedisDeliveryLedger },
    { provide: AbuseLedger, useClass: RedisAbuseLedger },
    { provide: IngestLimiter, useClass: RedisIngestLimiter },
    { provide: ScanHostGate, useClass: RedisScanHostGate },
    { provide: StoreLinkFilter, useClass: ProviderStoreLinkFilter },
    { provide: ShortLinkResolver, useClass: HttpShortLinkResolver },
    { provide: ListingFetcher, useClass: HttpListingFetcher },
    { provide: OfferFactsGateway, useClass: ProviderOfferFactsGateway },
    { provide: AffiliateLinkGateway, useClass: AffiliateLinksGateway },
    { provide: OfferPublisher, useClass: SalesPostOfferPublisher },
    AbuseGuardService,
    MonitorLimitsService,
    MonitorManagementService,
    WebhookEndpointService,
    OfferIntakeService,
    GroupWebhookService,
    OfferPublishingService,
    MonitorTickService,
    PageScanService,
    OfferMaintenanceService,
    OfferMonitorScheduler,
    OfferMonitorProcessor,
    PlanFeatureGuard,
  ],
})
export class OfferMonitorModule {}
