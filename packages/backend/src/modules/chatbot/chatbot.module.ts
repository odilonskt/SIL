import { Logger, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AutomationModule } from '../automation/automation.module';
import { SalesPostsService } from '../automation/sales-posts.service';
import { AnalyticsModule } from '../analytics/analytics.module';
import { AnalyticsService } from '../analytics/analytics.service';
import { MarketplaceModule } from '../marketplace/marketplace.module';
import { MarketplaceProviderRegistry } from '../marketplace/marketplace-provider.registry';
import { MarketplaceSearchService } from '../marketplace/marketplace-search.service';
import { GeminiClient } from '../shared/ai/gemini.client';
import { PlanAccessModule } from '../shared/plan-access/plan-access.module';
import { PrismaModule } from '../shared/prisma/prisma.module';
import { PrismaService } from '../shared/prisma/prisma.service';
import { RedisModule } from '../shared/redis/redis.module';
import { ZapiModule } from '../zapi/zapi.module';
import { ChatActionsService } from './actions/chat-actions.service';
import { PrismaPendingActionStore } from './actions/prisma-pending-action.store';
import { ChatAgent } from './agent/chat-agent';
import {
  ChatGlobalBudget,
  ChatQuotaGuard,
  ChatUsageRecorder,
  PendingActionStore,
} from './agent/chat-ports';
import { resolveChatRunLimits } from './agent/chat-run-limits';
import { LoggerChatUsageRecorder, PlanAccessChatQuotaGuard } from './agent/default-chat-ports';
import { ChatConversationRepository } from './chat-conversation.repository';
import { ChatRunLockService } from './chat-run-lock.service';
import { ChatbotController } from './chatbot.controller';
import { ChatbotEnabledGuard } from './chatbot-enabled.guard';
import { ChatbotService } from './chatbot.service';
import { ChatTrialService } from './trial/chat-trial.service';
import { ChatUserQuotaService } from './quota/chat-user-quota.service';
import { ChatbotQuotaGuard } from './quota/chatbot-quota.guard';
import { RedisChatGlobalBudget } from './quota/redis-chat-global-budget';
import { ChatToolRegistry, createDefaultChatToolRegistry } from './tools';

export function buildChatToolRegistry(
  search: MarketplaceSearchService,
  providers: MarketplaceProviderRegistry,
  analytics: AnalyticsService,
  prisma: PrismaService,
  salesPosts: SalesPostsService,
): ChatToolRegistry {
  return createDefaultChatToolRegistry({
    productSearch: {
      search: (userId, query, marketplace) => search.search(userId, query, marketplace),
      supportedMarketplaces: () => providers.searchableMarketplaces(),
    },
    clicks: analytics,
    drafts: {
      findDrafts: (userId, take) =>
        prisma.salesPost.findMany({
          // Só rascunho com destino: é o único que `agendar_post` consegue confirmar.
          where: { userId, status: 'DRAFT', targets: { some: {} } },
          select: { id: true, message: true },
          orderBy: { createdAt: 'desc' },
          take,
        }),
    },
    adDrafts: {
      findAffiliateLink: async (userId, productId) => {
        const link = await prisma.affiliateLink.findFirst({
          where: { userId, productId },
          select: { id: true, product: { select: { name: true } } },
          orderBy: { createdAt: 'desc' },
        });
        return link?.product ? { id: link.id, productName: link.product.name } : null;
      },
      createDraft: (userId, input) => salesPosts.createChatDraft(userId, input),
    },
    monitorOffers: {
      findRecentOffers: (userId, since, take) =>
        prisma.monitorOffer.findMany({
          where: { monitor: { userId }, createdAt: { gte: since } },
          select: { url: true, status: true },
          orderBy: { createdAt: 'desc' },
          take,
        }),
    },
    myProducts: {
      findMyProducts: async (userId, take) => {
        const links = await prisma.affiliateLink.findMany({
          where: { userId, productId: { not: null } },
          distinct: ['productId'],
          select: { product: { select: { id: true, name: true } } },
          orderBy: { createdAt: 'desc' },
          take,
        });
        return links.flatMap((link) => (link.product ? [link.product] : []));
      },
    },
  });
}

/**
 * Chat do painel (#880): agente (#909) + persistência, SSE, trava e cota que falha fechada. Está no `AppModule`, mas
 * toda rota responde 404 enquanto `CHATBOT_ENABLED` não for `true`. Ação pendente (#886): `PrismaPendingActionStore` propõe e
 * `ChatActionsService` confirma, cancela e desfaz. O uso por plano (BR-CHAT-008) entra trocando as portas.
 */
@Module({
  imports: [
    PlanAccessModule,
    PrismaModule,
    RedisModule,
    MarketplaceModule,
    AnalyticsModule,
    AutomationModule,
    ZapiModule,
  ],
  controllers: [ChatbotController],
  providers: [
    GeminiClient,
    // Fábrica DI: as ferramentas reais (#882) precisam da busca do marketplace e dos cliques do usuário.
    {
      provide: ChatToolRegistry,
      inject: [
        MarketplaceSearchService,
        MarketplaceProviderRegistry,
        AnalyticsService,
        PrismaService,
        SalesPostsService,
      ],
      useFactory: buildChatToolRegistry,
    },
    { provide: PendingActionStore, useClass: PrismaPendingActionStore },
    ChatActionsService,
    { provide: ChatUsageRecorder, useClass: LoggerChatUsageRecorder },
    // Pré-checagem e cobrança feitas pelo serviço antes do stream; o agente só repete conta/assinatura, sem cobrar.
    PlanAccessChatQuotaGuard,
    ChatbotQuotaGuard,
    { provide: ChatQuotaGuard, useExisting: ChatbotQuotaGuard },
    { provide: ChatGlobalBudget, useClass: RedisChatGlobalBudget },
    ChatUserQuotaService,
    ChatTrialService,
    ChatRunLockService,
    ChatConversationRepository,
    ChatbotEnabledGuard,
    ChatbotService,
    {
      provide: ChatAgent,
      inject: [
        GeminiClient,
        ChatToolRegistry,
        PendingActionStore,
        ChatUsageRecorder,
        PlanAccessChatQuotaGuard,
        ChatGlobalBudget,
        ConfigService,
      ],
      useFactory: (
        gemini: GeminiClient,
        registry: ChatToolRegistry,
        pendingActions: PendingActionStore,
        usage: ChatUsageRecorder,
        quota: PlanAccessChatQuotaGuard,
        budget: ChatGlobalBudget,
        config: ConfigService,
      ) =>
        new ChatAgent({
          gemini,
          registry,
          pendingActions,
          usage,
          quota,
          budget,
          limits: resolveChatRunLimits(config),
          logger: new Logger(ChatAgent.name),
        }),
    },
  ],
  exports: [ChatAgent],
})
export class ChatbotModule {}
