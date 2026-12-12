import { Logger, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { GeminiClient } from '../shared/ai/gemini.client';
import { PlanAccessModule } from '../shared/plan-access/plan-access.module';
import { ChatAgent } from './agent/chat-agent';
import { ChatQuotaGuard, ChatUsageRecorder, PendingActionStore } from './agent/chat-ports';
import { resolveChatRunLimits } from './agent/chat-run-limits';
import {
  LoggerChatUsageRecorder,
  PlanAccessChatQuotaGuard,
  UnavailablePendingActionStore,
} from './agent/default-chat-ports';
import { ChatToolRegistry, DEFAULT_CHAT_TOOLS } from './tools';

/**
 * Núcleo do agente do chat (#909): só providers. Sem controller, rota nem SSE, e fora do `AppModule` até o #855
 * expor o endpoint. A persistência de ação pendente (#886) e o uso por plano (BR-CHAT-008) entram trocando as portas.
 */
@Module({
  imports: [PlanAccessModule],
  providers: [
    GeminiClient,
    { provide: ChatToolRegistry, useFactory: () => new ChatToolRegistry(DEFAULT_CHAT_TOOLS) },
    { provide: PendingActionStore, useClass: UnavailablePendingActionStore },
    { provide: ChatUsageRecorder, useClass: LoggerChatUsageRecorder },
    { provide: ChatQuotaGuard, useClass: PlanAccessChatQuotaGuard },
    {
      provide: ChatAgent,
      inject: [
        GeminiClient,
        ChatToolRegistry,
        PendingActionStore,
        ChatUsageRecorder,
        ChatQuotaGuard,
        ConfigService,
      ],
      useFactory: (
        gemini: GeminiClient,
        registry: ChatToolRegistry,
        pendingActions: PendingActionStore,
        usage: ChatUsageRecorder,
        quota: ChatQuotaGuard,
        config: ConfigService,
      ) =>
        new ChatAgent({
          gemini,
          registry,
          pendingActions,
          usage,
          quota,
          limits: resolveChatRunLimits(config),
          logger: new Logger(ChatAgent.name),
        }),
    },
  ],
  exports: [ChatAgent],
})
export class ChatbotModule {}
