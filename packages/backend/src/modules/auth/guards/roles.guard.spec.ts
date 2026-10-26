import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { RolesGuard } from './roles.guard';

function createContext(userId: string): ExecutionContext {
  const request = { user: { userId } };
  return {
    getHandler: () => jest.fn(),
    getClass: () => jest.fn(),
    switchToHttp: () => ({
      getRequest: () => request,
    }),
  } as unknown as ExecutionContext;
}

describe('RolesGuard', () => {
  let guard: RolesGuard;
  let reflector: { getAllAndOverride: jest.Mock };
  let prisma: { user: { findUnique: jest.Mock } };

  beforeEach(async () => {
    reflector = { getAllAndOverride: jest.fn() };
    prisma = { user: { findUnique: jest.fn() } };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        RolesGuard,
        { provide: Reflector, useValue: reflector },
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();

    guard = module.get<RolesGuard>(RolesGuard);
  });

  it('permite o acesso quando a rota não exige nenhum papel específico', async () => {
    reflector.getAllAndOverride.mockReturnValue(undefined);

    await expect(guard.canActivate(createContext('user-1'))).resolves.toBe(true);
    expect(prisma.user.findUnique).not.toHaveBeenCalled();
  });

  it('nega quando o usuário não tem o papel exigido', async () => {
    reflector.getAllAndOverride.mockReturnValue(['ADMIN']);
    prisma.user.findUnique.mockResolvedValue({ role: 'USER' });

    await expect(guard.canActivate(createContext('user-1'))).rejects.toThrow(ForbiddenException);
  });

  it('nega quando o usuário do token não existe mais no banco', async () => {
    reflector.getAllAndOverride.mockReturnValue(['ADMIN']);
    prisma.user.findUnique.mockResolvedValue(null);

    await expect(guard.canActivate(createContext('deleted-user'))).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('permite quando o papel atual no banco bate com o exigido', async () => {
    reflector.getAllAndOverride.mockReturnValue(['ADMIN']);
    prisma.user.findUnique.mockResolvedValue({ role: 'ADMIN' });

    await expect(guard.canActivate(createContext('admin-1'))).resolves.toBe(true);
  });

  it('permite quando o papel do usuário está entre os múltiplos papéis aceitos pela rota', async () => {
    reflector.getAllAndOverride.mockReturnValue(['ADMIN', 'SUPPORT']);
    prisma.user.findUnique.mockResolvedValue({ role: 'SUPPORT' });

    await expect(guard.canActivate(createContext('support-1'))).resolves.toBe(true);
  });

  it('nega quando o papel do usuário não está entre os múltiplos papéis aceitos pela rota', async () => {
    reflector.getAllAndOverride.mockReturnValue(['ADMIN', 'ANALYST']);
    prisma.user.findUnique.mockResolvedValue({ role: 'SUPPORT' });

    await expect(guard.canActivate(createContext('support-1'))).rejects.toThrow(ForbiddenException);
  });

  it('relê o papel do banco em vez de confiar numa claim de role do JWT', async () => {
    // Este teste documenta a proteção contra rebaixamento de papel: mesmo
    // que o contexto de execução não carregue nenhuma claim de role, o
    // guard sempre consulta o Prisma pelo valor atual.
    reflector.getAllAndOverride.mockReturnValue(['ADMIN']);
    prisma.user.findUnique.mockResolvedValue({ role: 'USER' });

    await expect(guard.canActivate(createContext('demoted-admin'))).rejects.toThrow(
      ForbiddenException,
    );
    expect(prisma.user.findUnique).toHaveBeenCalledWith({
      where: { id: 'demoted-admin' },
      select: { role: true },
    });
  });
});
