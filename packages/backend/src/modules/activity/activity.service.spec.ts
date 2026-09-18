import { Test, TestingModule } from '@nestjs/testing';
import { ActivityService } from './activity.service';
import { PrismaService } from '../shared/prisma/prisma.service';

interface PrismaMock {
  auditLog: {
    findMany: jest.Mock;
    count: jest.Mock;
  };
}

describe('ActivityService', () => {
  let service: ActivityService;
  let prisma: PrismaMock;

  beforeEach(async () => {
    prisma = {
      auditLog: {
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
      },
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [ActivityService, { provide: PrismaService, useValue: prisma }],
    }).compile();

    service = module.get<ActivityService>(ActivityService);
  });

  it('só busca ações de feed do próprio usuário, nunca de outra conta', async () => {
    await service.getRecentActivity('user-1', 1, 10);

    const [{ where }] = prisma.auditLog.findMany.mock.calls[0];
    expect(where.userId).toBe('user-1');
    expect(where.action.in).not.toContain('LOGIN');
    expect(where.action.in).not.toContain('PASSWORD_CHANGED');
  });

  it('pagina com skip/take derivados de page e limit', async () => {
    await service.getRecentActivity('user-1', 3, 10);

    const [{ skip, take }] = prisma.auditLog.findMany.mock.calls[0];
    expect(skip).toBe(20);
    expect(take).toBe(10);
  });

  it('nunca deixa o limit passar do teto, mesmo se o cliente pedir mais', async () => {
    await service.getRecentActivity('user-1', 1, 500);

    const [{ take }] = prisma.auditLog.findMany.mock.calls[0];
    expect(take).toBe(50);
  });

  it('trata page menor que 1 como primeira página', async () => {
    await service.getRecentActivity('user-1', 0, 10);

    const [{ skip }] = prisma.auditLog.findMany.mock.calls[0];
    expect(skip).toBe(0);
  });

  it('calcula totalPages a partir do total real de registros', async () => {
    prisma.auditLog.count.mockResolvedValue(25);

    const result = await service.getRecentActivity('user-1', 1, 10);

    expect(result.meta).toEqual({ total: 25, page: 1, limit: 10, totalPages: 3 });
  });
});
