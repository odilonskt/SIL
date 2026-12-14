import { ForbiddenException, Injectable } from '@nestjs/common';
import { PlanAccessService } from '../../shared/plan-access/plan-access.service';
import { ChatGlobalBudget, ChatQuotaGuard } from '../agent/chat-ports';
import { chatAccountInactive, chatSubscriptionRequired } from '../chat-errors';
import { ChatUserQuotaService, type ChatQuotaTicket } from './chat-user-quota.service';

/**
 * `ChatQuotaGuard` real (BR-CHAT-011): conta ativa, assinatura válida (via `PlanAccessService`) e orçamento global.
 * `charge` soma o teto técnico por usuário. Tudo isso roda ANTES de abrir o stream, para o 403/429 ser HTTP.
 * O agente recebe só a parte sem cobrança (`PlanAccessChatQuotaGuard`), para a execução não ser cobrada duas vezes.
 */
@Injectable()
export class ChatbotQuotaGuard extends ChatQuotaGuard {
  constructor(
    private readonly planAccess: PlanAccessService,
    private readonly budget: ChatGlobalBudget,
    private readonly userQuota: ChatUserQuotaService,
  ) {
    super();
  }

  /** Sem cobrança: conta, assinatura e orçamento global. Lança HttpException tipada. */
  async assertCanChat(userId: string): Promise<void> {
    try {
      await this.planAccess.assertUserActive(userId);
    } catch (error) {
      if (error instanceof ForbiddenException) throw chatAccountInactive();
      throw error;
    }
    if ((await this.planAccess.getPlanTier(userId)) === null) throw chatSubscriptionRequired();
    await this.budget.assertAvailable();
  }

  /** Cobra o teto técnico (minuto e dia). Chamada só depois de `assertCanChat`, da conversa e da trava. */
  charge(userId: string): Promise<ChatQuotaTicket> {
    return this.userQuota.charge(userId);
  }
}
