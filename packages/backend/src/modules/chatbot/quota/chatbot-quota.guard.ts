import { ForbiddenException, Injectable } from '@nestjs/common';
import {
  PlanAccessService,
  type ChatMessageTicket,
} from '../../shared/plan-access/plan-access.service';
import { ChatGlobalBudget, ChatQuotaGuard } from '../agent/chat-ports';
import { chatAccountInactive } from '../chat-errors';
import { ChatUserQuotaService, type ChatQuotaTicket } from './chat-user-quota.service';

/**
 * `ChatQuotaGuard` real (BR-CHAT-011): conta ativa e orçamento global antes de qualquer cobrança.
 * `charge` soma o teto técnico por usuário (minuto e dia) e a cota MENSAL do plano (BR-CHAT-008,
 * `PlanAccessService.reserveChatMessage`: 403 `CHAT_MONTHLY_QUOTA`, atômica por usuário). Quem não tem assinatura válida
 * vale o plano FREE, então não há mais teste único (BR-CHAT-021/022 foram substituídas). Tudo roda ANTES de abrir o stream,
 * para o 403/429 ser HTTP. O agente recebe só a parte sem cobrança (`PlanAccessChatQuotaGuard`), para a execução não
 * ser cobrada duas vezes.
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

  /** Sem cobrança: conta e orçamento global. Lança HttpException tipada. */
  async assertCanChat(userId: string): Promise<void> {
    try {
      await this.planAccess.assertUserActive(userId);
    } catch (error) {
      if (error instanceof ForbiddenException) throw chatAccountInactive();
      throw error;
    }
    await this.budget.assertAvailable();
  }

  /**
   * Cobra o teto técnico e, depois, a cota mensal. Chamada só depois de `assertCanChat`, da conversa e da trava.
   * `refund()` devolve as duas (a execução do agente nunca chamou o modelo).
   */
  async charge(userId: string): Promise<ChatQuotaTicket> {
    const technical = await this.userQuota.charge(userId);
    let monthly: ChatMessageTicket;
    try {
      monthly = await this.planAccess.reserveChatMessage(userId);
    } catch (error) {
      await technical.refund();
      throw error;
    }
    return {
      refund: async () => {
        // Uma falha no estorno mensal (banco) não pode impedir o estorno técnico (Redis).
        try {
          await monthly.refund();
        } finally {
          await technical.refund();
        }
      },
    };
  }
}
