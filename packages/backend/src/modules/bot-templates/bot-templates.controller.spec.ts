import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { Reflector } from '@nestjs/core';
import { RolesGuard } from '../auth/guards/roles.guard';
import { PrismaService } from '../shared/prisma/prisma.service';
import { AdminBotTemplatesController, BotTemplatesController } from './bot-templates.controller';

/** Contexto HTTP de um handler do admin, como o Nest monta. */
function adminContext(
  userId: string,
  handler: keyof AdminBotTemplatesController = 'create',
): ExecutionContext {
  return {
    getHandler: () => AdminBotTemplatesController.prototype[handler],
    getClass: () => AdminBotTemplatesController,
    switchToHttp: () => ({ getRequest: () => ({ user: { userId } }) }),
  } as unknown as ExecutionContext;
}

describe('rotas de bots prontos', () => {
  const guardFor = (role: string) =>
    new RolesGuard(new Reflector(), {
      user: { findUnique: jest.fn().mockResolvedValue({ role }) },
    } as unknown as PrismaService);

  it('admin controller usa RolesGuard', () => {
    expect(Reflect.getMetadata(GUARDS_METADATA, AdminBotTemplatesController)).toContain(RolesGuard);
  });

  it('usuário comum em POST /admin/bot-templates: 403 antes do handler', async () => {
    await expect(guardFor('USER').canActivate(adminContext('u1'))).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('usuário comum em GET /admin/bot-templates com filtros: 403', async () => {
    await expect(guardFor('USER').canActivate(adminContext('u1', 'list'))).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('ADMIN passa', async () => {
    await expect(guardFor('ADMIN').canActivate(adminContext('a1'))).resolves.toBe(true);
  });

  it('rotas do cliente não exigem papel (só JWT e rate limit globais)', () => {
    expect(Reflect.getMetadata(GUARDS_METADATA, BotTemplatesController)).toBeUndefined();
  });
});
