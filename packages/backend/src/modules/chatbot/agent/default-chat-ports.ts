import { Injectable, Logger } from '@nestjs/common';
import { ForbiddenException } from '@nestjs/common';
import { PlanAccessService } from '../../shared/plan-access/plan-access.service';
import { ChatTrialService } from '../trial/chat-trial.service';
import { ChatQuotaGuard, ChatUsageRecorder } from './chat-ports';
import type { ChatUsageRecord } from './chat-ports';

/**
 * Padrão da cota: conta ativa e assinatura válida, pelos métodos que já existem no `PlanAccessService`
 * (`getPlanTier` devolve `null` sem assinatura válida), ou o teste único em curso. Cota por plano é BR-CHAT-008 (aberta).
 */
@Injectable()
export class PlanAccessChatQuotaGuard extends ChatQuotaGuard {
  constructor(
    private readonly planAccess: PlanAccessService,
    private readonly trial: ChatTrialService,
  ) {
    super();
  }

  async assertCanChat(userId: string): Promise<void> {
    await this.planAccess.assertUserActive(userId);
    // Sem assinatura só roda quem acabou de consumir o teste único (BR-CHAT-021, marcado em `ChatbotQuotaGuard.charge`).
    if (
      (await this.planAccess.getPlanTier(userId)) === null &&
      !(await this.trial.isUsed(userId))
    ) {
      throw new ForbiddenException('Assinatura ativa necessária para usar o chat');
    }
  }
}

/** Padrão do uso: só log (sem prompt, sem texto, sem chave), até o #855 decidir onde gravar. */
@Injectable()
export class LoggerChatUsageRecorder extends ChatUsageRecorder {
  private readonly logger = new Logger('ChatUsage');

  async record(usage: ChatUsageRecord): Promise<void> {
    this.logger.log(
      `chat_usage promptVersion=${usage.promptVersion} userId=${usage.userId} step=${usage.step} attempts=${usage.attempts} in=${usage.inputTokens} out=${usage.outputTokens} toolUse=${usage.toolUseTokens} costCents~${usage.estimatedCostCents.toFixed(4)} toolWeight=${usage.toolCostWeight}`,
    );
  }
}
