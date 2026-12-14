import { ForbiddenException } from '@nestjs/common';
import type { PlanAccessService } from '../../shared/plan-access/plan-access.service';
import type { ChatGlobalBudget } from '../agent/chat-ports';
import type { ChatTrialService } from '../trial/chat-trial.service';
import type { ChatUserQuotaService } from './chat-user-quota.service';
import { ChatbotQuotaGuard } from './chatbot-quota.guard';

function build(
  opts: {
    active?: boolean;
    tier?: string | null;
    budgetError?: Error;
    trialUsed?: boolean;
    claimWins?: boolean;
  } = {},
) {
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
  const claim = { release: jest.fn().mockResolvedValue(undefined) };
  const trial = {
    isUsed: jest.fn().mockResolvedValue(opts.trialUsed ?? false),
    claim: jest.fn().mockResolvedValue(opts.claimWins === false ? null : claim),
  };
  const guard = new ChatbotQuotaGuard(
    planAccess as unknown as PlanAccessService,
    budget as unknown as ChatGlobalBudget,
    userQuota as unknown as ChatUserQuotaService,
    trial as unknown as ChatTrialService,
  );
  return { guard, planAccess, budget, userQuota, ticket, trial, claim };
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

  it('sem assinatura e teste não usado: passa (teste único) e olha o orçamento', async () => {
    const { guard, budget } = build({ tier: null });
    await expect(guard.assertCanChat('u1')).resolves.toBeUndefined();
    expect(budget.assertAvailable).toHaveBeenCalled();
  });

  it('sem assinatura e teste já usado: 403 CHAT_TRIAL_USED com a oferta de plano, sem olhar o orçamento', async () => {
    const { guard, budget } = build({ tier: null, trialUsed: true });
    await expect(guard.assertCanChat('u1')).rejects.toMatchObject({
      status: 403,
      response: {
        code: 'CHAT_TRIAL_USED',
        planOffer: { question: 'Quer ativar um plano que inclui isso?', plansPath: '/precos' },
      },
    });
    expect(budget.assertAvailable).not.toHaveBeenCalled();
  });

  it('com assinatura o teste único nem é consultado', async () => {
    const { guard, trial } = build({ trialUsed: true });
    await expect(guard.assertCanChat('u1')).resolves.toBeUndefined();
    expect(trial.isUsed).not.toHaveBeenCalled();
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

  it('charge com assinatura não toca no teste único', async () => {
    const { guard, trial } = build();
    await guard.charge('u1');
    expect(trial.claim).not.toHaveBeenCalled();
  });

  it('charge sem assinatura consome o teste e o estorno devolve teste e cota', async () => {
    const { guard, trial, claim, ticket } = build({ tier: null });
    const charged = await guard.charge('u1');
    expect(trial.claim).toHaveBeenCalledWith('u1');
    await charged.refund();
    expect(claim.release).toHaveBeenCalledTimes(1);
    expect(ticket.refund).toHaveBeenCalledTimes(1);
  });

  it('corrida: quem perde o teste recebe a oferta e a cota é estornada', async () => {
    const { guard, ticket } = build({ tier: null, claimWins: false });
    await expect(guard.charge('u1')).rejects.toMatchObject({
      status: 403,
      response: { code: 'CHAT_TRIAL_USED' },
    });
    expect(ticket.refund).toHaveBeenCalledTimes(1);
  });

  it('Redis fora ao marcar o teste: erro propagado (falha fechada) e cota estornada', async () => {
    const { guard, trial, ticket } = build({ tier: null });
    trial.claim.mockRejectedValueOnce(new Error('503'));
    await expect(guard.charge('u1')).rejects.toThrow('503');
    expect(ticket.refund).toHaveBeenCalledTimes(1);
  });
});
