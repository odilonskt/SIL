import { Injectable, Logger } from '@nestjs/common';
import { hashRecipient } from '../../shared/mail/pii/hash-recipient';
import { PlanAccessService } from '../../shared/plan-access/plan-access.service';
import { ChatQuotaGuard, ChatUsageRecorder } from './chat-ports';
import type { ChatUsageRecord } from './chat-ports';

/**
 * Padrão da cota: só conta ativa. A cota mensal do plano (BR-CHAT-008) é cobrada UMA vez, antes do stream, por
 * `ChatbotQuotaGuard.charge`; sem assinatura válida vale o plano FREE.
 */
@Injectable()
export class PlanAccessChatQuotaGuard extends ChatQuotaGuard {
  constructor(private readonly planAccess: PlanAccessService) {
    super();
  }

  async assertCanChat(userId: string): Promise<void> {
    await this.planAccess.assertUserActive(userId);
  }
}

/** Padrão do uso: só log (sem prompt, sem texto, sem chave), até o #855 decidir onde gravar. */
@Injectable()
export class LoggerChatUsageRecorder extends ChatUsageRecorder {
  private readonly logger = new Logger('ChatUsage');

  async record(usage: ChatUsageRecord): Promise<void> {
    this.logger.log(
      `chat_usage promptVersion=${usage.promptVersion} user=${hashRecipient(usage.userId)} step=${usage.step} attempts=${usage.attempts} in=${usage.inputTokens} out=${usage.outputTokens} toolUse=${usage.toolUseTokens} costCents~${usage.estimatedCostCents.toFixed(4)} toolWeight=${usage.toolCostWeight}`,
    );
  }
}
