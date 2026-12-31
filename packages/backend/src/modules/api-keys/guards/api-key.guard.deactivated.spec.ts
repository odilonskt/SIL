import { ExecutionContext } from '@nestjs/common';
import { ApiKeyGuard } from './api-key.guard';

// BR-USER-004: a chave de uma conta desativada responde igual a chave revogada.
describe('ApiKeyGuard: dono desativado', () => {
  it('recusa com 401 sem contar uso', async () => {
    const prisma = {
      apiKey: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'k1',
          userId: 'u1',
          revokedAt: null,
          expiresAt: null,
          writeAccess: 'PUBLISH',
          user: { isActive: false },
        }),
        update: jest.fn(),
      },
    };
    const planAccess = { hasApiAccess: jest.fn() };
    const guard = new ApiKeyGuard(prisma as never, {} as never, planAccess as never);
    const request = { query: {}, header: () => 'ak_live_teste' };
    const context = {
      switchToHttp: () => ({ getRequest: () => request }),
    } as unknown as ExecutionContext;

    await expect(guard.canActivate(context)).rejects.toMatchObject({
      status: 401,
      message: 'Chave de API inválida',
    });
    expect(prisma.apiKey.update).not.toHaveBeenCalled();
    expect(planAccess.hasApiAccess).not.toHaveBeenCalled();
  });
});
