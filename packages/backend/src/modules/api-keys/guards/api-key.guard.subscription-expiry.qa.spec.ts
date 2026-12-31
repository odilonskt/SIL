import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { ApiKeyGuard } from './api-key.guard';

// Defeito corrigido (issues #75 e #91): o guard ignorava Subscription.expiresAt
// e reimplementava a regra de plano em vez de usar o PlanAccessService.
describe('ApiKeyGuard com assinatura vencida (QA)', () => {
  it('recusa (403) quando a assinatura esta ACTIVE mas expiresAt ja passou', async () => {
    const prisma = {
      apiKey: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'k1',
          userId: 'u1',
          revokedAt: null,
          expiresAt: null,
          user: { isActive: true },
        }),
        update: jest.fn().mockResolvedValue({}),
      },
      apiKeyRequestLog: { count: jest.fn().mockResolvedValue(0) },
    };
    // PlanAccessService é quem decide hasAccess hoje (regra isSubscriptionValid
    // inclui expiresAt); aqui simulamos a resposta dele para uma assinatura
    // ACTIVE com expiresAt no passado: hasAccess = false.
    const planAccess = {
      hasApiAccess: jest.fn().mockResolvedValue({ hasAccess: false, maxApiRequestsPerMonth: null }),
    };
    const guard = new ApiKeyGuard(
      prisma as never,
      { record: jest.fn() } as never,
      planAccess as never,
    );
    const request = { query: {}, header: () => 'raw-key', method: 'GET', path: '/x' };
    const ctx = {
      switchToHttp: () => ({ getRequest: () => request }),
    } as unknown as ExecutionContext;

    await expect(guard.canActivate(ctx)).rejects.toBeInstanceOf(ForbiddenException);
    expect(planAccess.hasApiAccess).toHaveBeenCalledWith('u1');
  });
});
