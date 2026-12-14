import { Injectable, Logger } from '@nestjs/common';
import { ForbiddenException } from '@nestjs/common';
import { PlanAccessService } from '../../shared/plan-access/plan-access.service';
import { PendingActionStore, ChatQuotaGuard, ChatUsageRecorder } from './chat-ports';
import type { ChatUsageRecord } from './chat-ports';

/**
 * Padrão da cota: conta ativa e assinatura válida, pelos métodos que já existem no `PlanAccessService`
 * (`getPlanTier` devolve `null` sem assinatura válida). Cota por plano é BR-CHAT-008 (aberta).
 */
@Injectable()
export class PlanAccessChatQuotaGuard extends ChatQuotaGuard {
  constructor(private readonly planAccess: PlanAccessService) {
    super();
  }

  async assertCanChat(userId: string): Promise<void> {
    await this.planAccess.assertUserActive(userId);
    if ((await this.planAccess.getPlanTier(userId)) === null) {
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

/** Falha fechada até o #886: sem persistência de ação pendente, nenhuma ação `act` é proposta. */
@Injectable()
export class UnavailablePendingActionStore extends PendingActionStore {
  create(): Promise<string> {
    return Promise.reject(new Error('PendingActionStore sem implementação (#886)'));
  }
}
