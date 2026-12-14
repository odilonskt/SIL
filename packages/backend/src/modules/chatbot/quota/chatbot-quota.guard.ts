import { ForbiddenException, Injectable } from '@nestjs/common';
import { PlanAccessService } from '../../shared/plan-access/plan-access.service';
import { ChatGlobalBudget, ChatQuotaGuard } from '../agent/chat-ports';
import { chatAccountInactive, chatTrialUsed } from '../chat-errors';
import { buildChatPlanOffer } from '../trial/chat-plan-offer';
import { ChatTrialService } from '../trial/chat-trial.service';
import { ChatUserQuotaService, type ChatQuotaTicket } from './chat-user-quota.service';

/**
 * `ChatQuotaGuard` real (BR-CHAT-011): conta ativa, assinatura válida (via `PlanAccessService`) e orçamento global.
 * `charge` soma o teto técnico por usuário e, sem assinatura, consome o teste único (`ChatTrialService`). Tudo isso roda ANTES de abrir o stream, para o 403/429 ser HTTP.
 * O agente recebe só a parte sem cobrança (`PlanAccessChatQuotaGuard`), para a execução não ser cobrada duas vezes.
 */
@Injectable()
export class ChatbotQuotaGuard extends ChatQuotaGuard {
  constructor(
    private readonly planAccess: PlanAccessService,
    private readonly budget: ChatGlobalBudget,
    private readonly userQuota: ChatUserQuotaService,
    private readonly trial: ChatTrialService,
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
    // Sem assinatura válida só o teste único passa (BR-CHAT-021); já usado, a resposta é a oferta de plano (BR-CHAT-022).
    if ((await this.planAccess.getPlanTier(userId)) === null && (await this.trial.isUsed(userId))) {
      throw chatTrialUsed(buildChatPlanOffer());
    }
    await this.budget.assertAvailable();
  }

  /** Cobra o teto técnico (minuto e dia). Chamada só depois de `assertCanChat`, da conversa e da trava. */
  async charge(userId: string): Promise<ChatQuotaTicket> {
    const ticket = await this.userQuota.charge(userId);
    if ((await this.planAccess.getPlanTier(userId)) !== null) return ticket;
    // Sem assinatura: consome o teste único de forma atômica; quem perde a corrida recebe a oferta e é estornado.
    let claim;
    try {
      claim = await this.trial.claim(userId);
    } catch (error) {
      await ticket.refund();
      throw error;
    }
    if (!claim) {
      await ticket.refund();
      throw chatTrialUsed(buildChatPlanOffer());
    }
    return {
      refund: async () => {
        await claim.release();
        await ticket.refund();
      },
    };
  }
}
