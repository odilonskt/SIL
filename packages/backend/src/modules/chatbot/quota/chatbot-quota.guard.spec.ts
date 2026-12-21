import { ForbiddenException, HttpException } from '@nestjs/common';
import type { PlanAccessService } from '../../shared/plan-access/plan-access.service';
import type { ChatGlobalBudget } from '../agent/chat-ports';
import type { ChatUserQuotaService } from './chat-user-quota.service';
import { ChatbotQuotaGuard } from './chatbot-quota.guard';

function build(opts: { active?: boolean; budgetError?: Error; monthlyError?: Error } = {}) {
  const monthly = { refund: jest.fn().mockResolvedValue(undefined) };
  const planAccess = {
    assertUserActive: jest.fn(async () => {
      if (opts.active === false) throw new ForbiddenException('Usuário inativo');
    }),
    reserveChatMessage: jest.fn(async () => {
      if (opts.monthlyError) throw opts.monthlyError;
      return monthly;
    }),
  };
  const budget = {
    assertAvailable: jest.fn(async () => {
      if (opts.budgetError) throw opts.budgetError;
    }),
    addSpend: jest.fn(),
  };
  const technical = { refund: jest.fn().mockResolvedValue(undefined) };
  const userQuota = { charge: jest.fn().mockResolvedValue(technical) };
  const guard = new ChatbotQuotaGuard(
    planAccess as unknown as PlanAccessService,
    budget as unknown as ChatGlobalBudget,
    userQuota as unknown as ChatUserQuotaService,
  );
  return { guard, planAccess, budget, userQuota, technical, monthly };
}

describe('ChatbotQuotaGuard', () => {
  it('assertCanChat: conta ativa e orçamento ok passa sem cobrar', async () => {
    const { guard, budget, userQuota, planAccess } = build();
    await expect(guard.assertCanChat('u1')).resolves.toBeUndefined();
    expect(budget.assertAvailable).toHaveBeenCalled();
    expect(userQuota.charge).not.toHaveBeenCalled();
    expect(planAccess.reserveChatMessage).not.toHaveBeenCalled();
  });

  it('conta inativa: 403 CHAT_ACCOUNT_INACTIVE', async () => {
    const { guard } = build({ active: false });
    await expect(guard.assertCanChat('u1')).rejects.toMatchObject({
      status: 403,
      response: { code: 'CHAT_ACCOUNT_INACTIVE' },
    });
  });

  it('orçamento global esgotado: o erro sobe', async () => {
    const err = new HttpException('x', 429);
    const { guard } = build({ budgetError: err });
    await expect(guard.assertCanChat('u1')).rejects.toBe(err);
  });

  it('charge cobra o teto técnico e a cota mensal; refund devolve as duas', async () => {
    const { guard, userQuota, planAccess, technical, monthly } = build();
    const ticket = await guard.charge('u1');
    expect(userQuota.charge).toHaveBeenCalledWith('u1');
    expect(planAccess.reserveChatMessage).toHaveBeenCalledWith('u1');
    await ticket.refund();
    expect(monthly.refund).toHaveBeenCalledTimes(1);
    expect(technical.refund).toHaveBeenCalledTimes(1);
  });

  it('cota mensal esgotada (403 CHAT_MONTHLY_QUOTA): propaga e estorna o teto técnico', async () => {
    const err = new HttpException({ code: 'CHAT_MONTHLY_QUOTA' }, 403);
    const { guard, technical } = build({ monthlyError: err });
    await expect(guard.charge('u1')).rejects.toBe(err);
    expect(technical.refund).toHaveBeenCalledTimes(1);
  });

  it('refund: falha no estorno mensal não impede o estorno técnico', async () => {
    const { guard, technical, monthly } = build();
    monthly.refund.mockRejectedValueOnce(new Error('banco fora'));
    const ticket = await guard.charge('u1');
    await expect(ticket.refund()).rejects.toThrow('banco fora');
    expect(technical.refund).toHaveBeenCalledTimes(1);
  });
});
