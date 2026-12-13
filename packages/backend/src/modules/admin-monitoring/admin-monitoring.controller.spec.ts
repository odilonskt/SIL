import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { RolesGuard } from '../auth/guards/roles.guard';
import { AdminMonitoringController } from './admin-monitoring.controller';

const ctx = (handler: () => unknown): ExecutionContext =>
  ({
    getHandler: () => handler,
    getClass: () => AdminMonitoringController,
    switchToHttp: () => ({ getRequest: () => ({ user: { userId: 'u1' } }) }),
  }) as unknown as ExecutionContext;

describe('AdminMonitoringController (RolesGuard)', () => {
  const proto = AdminMonitoringController.prototype;

  it.each([
    ['ai', proto.ai],
    ['health', proto.health],
  ])('%s: usuário que não é ADMIN recebe 403', async (_name, handler) => {
    const prisma = { user: { findUnique: jest.fn().mockResolvedValue({ role: 'USER' }) } };
    const guard = new RolesGuard(new Reflector(), prisma as never);
    await expect(guard.canActivate(ctx(handler))).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('ADMIN passa', async () => {
    const prisma = { user: { findUnique: jest.fn().mockResolvedValue({ role: 'ADMIN' }) } };
    const guard = new RolesGuard(new Reflector(), prisma as never);
    await expect(guard.canActivate(ctx(proto.ai))).resolves.toBe(true);
  });
});
