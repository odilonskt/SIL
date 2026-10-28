import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { ApiKeyGuard } from './api-key.guard';

// DEFEITO CONHECIDO (issue [qa] api-keys: guard ignora vencimento da assinatura).
// Ao corrigir, troque `it.failing` por `it`.
describe('ApiKeyGuard com assinatura vencida (QA)', () => {
  it.failing('recusa (403) quando a assinatura esta ACTIVE mas expiresAt ja passou', async () => {
    const prisma = {
      apiKey: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'k1',
          userId: 'u1',
          revokedAt: null,
          expiresAt: null,
          user: {
            subscription: {
              status: 'ACTIVE',
              expiresAt: new Date(Date.now() - 24 * 3600 * 1000),
              plan: { apiEnabled: true, maxApiRequestsPerMonth: null },
            },
          },
        }),
        update: jest.fn().mockResolvedValue({}),
      },
      apiKeyRequestLog: { count: jest.fn().mockResolvedValue(0) },
    };
    const guard = new ApiKeyGuard(prisma as never, { record: jest.fn() } as never);
    const request = { query: {}, header: () => 'raw-key', method: 'GET', path: '/x' };
    const ctx = {
      switchToHttp: () => ({ getRequest: () => request }),
    } as unknown as ExecutionContext;

    await expect(guard.canActivate(ctx)).rejects.toBeInstanceOf(ForbiddenException);
  });
});
