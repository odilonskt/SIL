import { Test } from '@nestjs/testing';
import { ActivityService } from './activity.service';
import { PrismaService } from '../shared/prisma/prisma.service';

// DEFEITO CONHECIDO (issue [qa] activity: page/limit invalidos). Ao corrigir, troque `it.failing` por `it`.
describe('ActivityService paginacao invalida (QA)', () => {
  const build = async () => {
    const prisma = {
      auditLog: {
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
      },
    };
    const mod = await Test.createTestingModule({
      providers: [ActivityService, { provide: PrismaService, useValue: prisma }],
    }).compile();
    return { service: mod.get(ActivityService), prisma };
  };

  // O controller faz Number(page): ?page=abc chega como NaN e Math.max(1, NaN) continua NaN.
  it.failing('nunca envia skip/take NaN ao Prisma (que responderia 500)', async () => {
    const { service, prisma } = await build();
    await service.getRecentActivity('u1', Number('abc'), Number('abc'));
    const [args] = prisma.auditLog.findMany.mock.calls[0];
    expect(Number.isFinite(args.skip)).toBe(true);
    expect(Number.isFinite(args.take)).toBe(true);
  });

  it.failing('nunca envia skip fracionario (page=1.5)', async () => {
    const { service, prisma } = await build();
    await service.getRecentActivity('u1', 1.5, 3);
    expect(Number.isInteger(prisma.auditLog.findMany.mock.calls[0][0].skip)).toBe(true);
  });
});
