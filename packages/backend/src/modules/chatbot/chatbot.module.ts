import { Logger, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { GeminiClient } from '../shared/ai/gemini.client';
import { PlanAccessModule } from '../shared/plan-access/plan-access.module';
import { PrismaModule } from '../shared/prisma/prisma.module';
import { RedisModule } from '../shared/redis/redis.module';
import { ChatAgent } from './agent/chat-agent';
import {
  ChatGlobalBudget,
  ChatQuotaGuard,
  ChatUsageRecorder,
  PendingActionStore,
} from './agent/chat-ports';
import { resolveChatRunLimits } from './agent/chat-run-limits';
import {
  LoggerChatUsageRecorder,
  PlanAccessChatQuotaGuard,
  UnavailablePendingActionStore,
} from './agent/default-chat-ports';
import { ChatConversationRepository } from './chat-conversation.repository';
import { ChatRunLockService } from './chat-run-lock.service';
import { ChatbotController } from './chatbot.controller';
import { ChatbotEnabledGuard } from './chatbot-enabled.guard';
import { ChatbotService } from './chatbot.service';
import { ChatUserQuotaService } from './quota/chat-user-quota.service';
import { ChatbotQuotaGuard } from './quota/chatbot-quota.guard';
import { RedisChatGlobalBudget } from './quota/redis-chat-global-budget';
import { ChatToolRegistry, DEFAULT_CHAT_TOOLS } from './tools';

/**
 * Chat do painel (#880): agente (#909) + persistência, SSE, trava e cota que falha fechada. Está no `AppModule`, mas
 * toda rota responde 404 enquanto `CHATBOT_ENABLED` não for `true`. A persistência de ação pendente (#886) e o uso por
 * plano (BR-CHAT-008) entram trocando as portas.
 */
@Module({
  imports: [PlanAccessModule, PrismaModule, RedisModule],
  controllers: [ChatbotController],
  providers: [
    GeminiClient,
    { provide: ChatToolRegistry, useFactory: () => new ChatToolRegistry(DEFAULT_CHAT_TOOLS) },
    { provide: PendingActionStore, useClass: UnavailablePendingActionStore },
    { provide: ChatUsageRecorder, useClass: LoggerChatUsageRecorder },
    // Pré-checagem e cobrança feitas pelo serviço antes do stream; o agente só repete conta/assinatura, sem cobrar.
    PlanAccessChatQuotaGuard,
    ChatbotQuotaGuard,
    { provide: ChatQuotaGuard, useExisting: ChatbotQuotaGuard },
    { provide: ChatGlobalBudget, useClass: RedisChatGlobalBudget },
    ChatUserQuotaService,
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
