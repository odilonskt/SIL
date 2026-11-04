import { ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ActivityService } from './activity.service';
import { ActivityController } from './activity.controller';
import { GetActivityQueryDto } from './dto/get-activity-query.dto';
import { PrismaService } from '../shared/prisma/prisma.service';

describe('ActivityService paginacao invalida (QA)', () => {
  const build = async () => {
    const prisma = {
      auditLog: {
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
      },
    };
    const mod = await Test.createTestingModule({
      controllers: [ActivityController],
      providers: [ActivityService, { provide: PrismaService, useValue: prisma }],
    }).compile();
    return { service: mod.get(ActivityService), controller: mod.get(ActivityController), prisma };
  };

  const pipe = new ValidationPipe({
    whitelist: true,
    transform: true,
    forbidNonWhitelisted: true,
  });
  const validate = (q: object) =>
    pipe.transform(q, { type: 'query', metatype: GetActivityQueryDto });

  it('nunca envia skip/take NaN ao Prisma (que responderia 500)', async () => {
    const { service, prisma } = await build();
    await service.getRecentActivity('u1', Number('abc'), Number('abc'));
    const [args] = prisma.auditLog.findMany.mock.calls[0];
    expect(Number.isFinite(args.skip)).toBe(true);
    expect(Number.isFinite(args.take)).toBe(true);
  });

  it('nunca envia skip fracionario (page=1.5)', async () => {
    const { service, prisma } = await build();
    await service.getRecentActivity('u1', 1.5, 3);
    expect(Number.isInteger(prisma.auditLog.findMany.mock.calls[0][0].skip)).toBe(true);
  });

  it.each([
    { page: 'abc' },
    { limit: 'abc' },
    { page: '1.5' },
    { page: '0' },
    { limit: '51' },
    { limit: '0' },
    { page: '1e21' },
    { page: '100001' },
    { page: '50000000', limit: '50' },
    { foo: '1' },
  ])('DTO responde 400 para %j', async (q) => {
    await expect(validate(q)).rejects.toMatchObject({ status: 400 });
  });

  it('DTO aceita valores validos', async () => {
    await expect(validate({ page: '2', limit: '50' })).resolves.toMatchObject({
      page: 2,
      limit: 50,
    });
  });

  it('DTO aceita page=100000 (limite superior)', async () => {
    await expect(validate({ page: '100000' })).resolves.toMatchObject({ page: 100000 });
  });

  it('padroes 1/10 e page=2&limit=50 vira skip=50, take=50, com userId do token', async () => {
    const { controller, prisma } = await build();
    const user = { userId: 'u1' } as never;
    await controller.getMyActivity(user, {});
    await controller.getMyActivity(user, { page: 2, limit: 50 });
    const [first, second] = prisma.auditLog.findMany.mock.calls.map((c) => c[0]);
    expect(first).toMatchObject({ skip: 0, take: 10, where: { userId: 'u1' } });
    expect(second).toMatchObject({ skip: 50, take: 50, where: { userId: 'u1' } });
  });
});
