import { ForbiddenException } from '@nestjs/common';
import type { PlanAccessService } from '../../shared/plan-access/plan-access.service';
import type { ChatGlobalBudget } from '../agent/chat-ports';
import type { ChatUserQuotaService } from './chat-user-quota.service';
import { ChatbotQuotaGuard } from './chatbot-quota.guard';

function build(opts: { active?: boolean; tier?: string | null; budgetError?: Error } = {}) {
  const planAccess = {
    assertUserActive: jest.fn(async () => {
      if (opts.active === false) throw new ForbiddenException('Usuário inativo');
    }),
    getPlanTier: jest.fn().mockResolvedValue(opts.tier === undefined ? 'PRO' : opts.tier),
  };
  const budget = {
    assertAvailable: jest.fn(async () => {
      if (opts.budgetError) throw opts.budgetError;
    }),
    addSpend: jest.fn(),
  };
  const ticket = { refund: jest.fn() };
  const userQuota = { charge: jest.fn().mockResolvedValue(ticket) };
  const guard = new ChatbotQuotaGuard(
    planAccess as unknown as PlanAccessService,
    budget as unknown as ChatGlobalBudget,
    userQuota as unknown as ChatUserQuotaService,
  );
  return { guard, planAccess, budget, userQuota, ticket };
}

describe('ChatbotQuotaGuard', () => {
  it('conta ativa, assinatura e orçamento ok: passa sem cobrar', async () => {
    const { guard, budget, userQuota } = build();
    await expect(guard.assertCanChat('u1')).resolves.toBeUndefined();
    expect(budget.assertAvailable).toHaveBeenCalled();
    expect(userQuota.charge).not.toHaveBeenCalled();
  });

  it('conta inativa: 403 CHAT_ACCOUNT_INACTIVE', async () => {
    const { guard } = build({ active: false });
    await expect(guard.assertCanChat('u1')).rejects.toMatchObject({
      status: 403,
      response: { code: 'CHAT_ACCOUNT_INACTIVE' },
    });
  });

  it('sem assinatura válida: 403 CHAT_SUBSCRIPTION_REQUIRED, sem olhar o orçamento', async () => {
    const { guard, budget } = build({ tier: null });
    await expect(guard.assertCanChat('u1')).rejects.toMatchObject({
      status: 403,
      response: { code: 'CHAT_SUBSCRIPTION_REQUIRED' },
    });
    expect(budget.assertAvailable).not.toHaveBeenCalled();
  });

  it('orçamento global esgotado propaga o erro tipado', async () => {
    const err = Object.assign(new Error('x'), { status: 429 });
    const { guard } = build({ budgetError: err });
    await expect(guard.assertCanChat('u1')).rejects.toBe(err);
  });

  it('charge delega ao teto técnico e devolve o ticket', async () => {
    const { guard, userQuota, ticket } = build();
    await expect(guard.charge('u1')).resolves.toBe(ticket);
    expect(userQuota.charge).toHaveBeenCalledWith('u1');
  });
});
