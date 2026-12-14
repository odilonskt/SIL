import 'reflect-metadata';
import { ConfigService } from '@nestjs/config';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { ROLES_KEY } from '../auth/decorators/roles.decorator';
import { RolesGuard } from '../auth/guards/roles.guard';
import { AdminCustomersController } from './admin-customers.controller';
import { BadRequestException } from '@nestjs/common';
import { PlanTier } from '../../../generated/prisma/client';
import { AdminCustomersService, escapeLike } from './admin-customers.service';
import { CustomersListQueryDto, CustomersMetricsQueryDto } from './dto/customers-query.dto';

const errorsOf = async <T extends object>(cls: new () => T, plain: object) =>
  (await validate(plainToInstance(cls, plain), { whitelist: true, forbidNonWhitelisted: true }))
    .length;

function makeService(ttl = 60) {
  const prisma = {
    user: { count: jest.fn(), findMany: jest.fn().mockResolvedValue([]) },
    subscription: { groupBy: jest.fn().mockResolvedValue([{ planId: 'p1', _count: { _all: 2 } }]) },
    plan: { findMany: jest.fn().mockResolvedValue([{ id: 'p1', tier: 'PRO' }]) },
    auditLog: { create: jest.fn().mockResolvedValue({}) },
    $transaction: jest.fn((fn: (tx: unknown) => unknown) => fn(prisma)),
  };
  // total 5, novos 2, inativos 1
  prisma.user.count.mockImplementation(({ where }: { where: Record<string, unknown> }) =>
    Promise.resolve(where.createdAt ? 2 : where.isActive === false ? 1 : 5),
  );
  const config = { get: () => ttl } as unknown as ConfigService;
  const service = new AdminCustomersService(prisma as never, config);
  return { prisma, service };
}

describe('AdminCustomersController (guards)', () => {
  it.each(['metrics', 'list'] as const)('%s exige somente ADMIN e usa RolesGuard', (method) => {
    const handler = AdminCustomersController.prototype[method];
    expect(Reflect.getMetadata(ROLES_KEY, handler)).toEqual(['ADMIN']);
    const guards = Reflect.getMetadata('__guards__', AdminCustomersController) as unknown[];
    expect(guards).toContain(RolesGuard);
  });

  it('limita nos dois throttlers', () => {
    const keys = Reflect.getMetadataKeys(AdminCustomersController).filter((k: string) =>
      String(k).startsWith('THROTTLER:LIMIT'),
    );
    expect(keys.sort()).toEqual(['THROTTLER:LIMITapi-key', 'THROTTLER:LIMITdefault']);
  });
});

describe('DTOs', () => {
  it('period só 7/30/90', async () => {
    expect(await errorsOf(CustomersMetricsQueryDto, { period: '15' })).toBe(1);
    expect(await errorsOf(CustomersMetricsQueryDto, { period: '30' })).toBe(0);
  });

  it('limit máximo 50, campos desconhecidos (role) rejeitados', async () => {
    expect(await errorsOf(CustomersListQueryDto, { limit: '51' })).toBe(1);
    expect(await errorsOf(CustomersListQueryDto, { limit: '50' })).toBe(0);
    expect(await errorsOf(CustomersListQueryDto, { role: 'ADMIN' })).toBe(1);
    expect(await errorsOf(CustomersListQueryDto, { plan: 'GOLD' })).toBe(1);
  });

  it('plan aceita todo valor do enum PlanTier e NONE; desconhecido dá 400', async () => {
    for (const plan of [...Object.values(PlanTier), 'NONE']) {
      expect(await errorsOf(CustomersListQueryDto, { plan })).toBe(0);
    }
    expect(await errorsOf(CustomersListQueryDto, { plan: 'INEXISTENTE' })).toBe(1);
  });

  it('page limitada a 1000', async () => {
    expect(await errorsOf(CustomersListQueryDto, { page: '1001' })).toBe(1);
    expect(await errorsOf(CustomersListQueryDto, { page: '1000' })).toBe(0);
  });

  it('datas de cadastro só ISO estrito (semana ISO e datas impossíveis dão 400)', async () => {
    expect(await errorsOf(CustomersListQueryDto, { signupFrom: '2020-W10' })).toBe(1);
    expect(await errorsOf(CustomersListQueryDto, { signupTo: '2020-02-31' })).toBe(1);
    expect(await errorsOf(CustomersListQueryDto, { signupFrom: '2020-03-01' })).toBe(0);
  });
});

describe('AdminCustomersService', () => {
  it('conta total, ativos, inativos, novos e por plano; cancelados/conversão indisponíveis', async () => {
    const { service } = makeService();
    const m = await service.getMetrics('admin-1', 7);
    expect(m).toMatchObject({ period: 7, total: 5, newSignups: 2, active: 4, inactive: 1 });
    expect(m.byPlan).toEqual([
      { tier: 'PRO', count: 2 },
      { tier: 'NONE', count: 3 },
    ]);
    expect(m.canceled).toEqual({ available: false, value: null });
    expect(m.trialConversion).toEqual({ available: false, value: null });
  });

  it('grava AuditLog por consulta, sem o termo buscado', async () => {
    const { prisma, service } = makeService();
    await service.getMetrics('admin-1', 30);
    await service.list('admin-1', { search: 'segredo@x.com', plan: 'PRO' });
    const rows = prisma.auditLog.create.mock.calls.map((c) => c[0].data);
    expect(rows).toHaveLength(2);
    expect(rows.every((r) => r.userId === 'admin-1' && r.entity === 'CustomerMetrics')).toBe(true);
    expect(JSON.stringify(rows)).not.toContain('segredo');
  });

  it('audita ip e user-agent', async () => {
    const { prisma, service } = makeService();
    await service.getMetrics('a', 7, { ip: '1.2.3.4', userAgent: 'jest' });
    expect(prisma.auditLog.create.mock.calls[0][0].data).toMatchObject({
      ip: '1.2.3.4',
      userAgent: 'jest',
    });
  });

  it('escapa curingas do LIKE na busca e rejeita data inválida no serviço', async () => {
    expect(escapeLike('50%_a\\b')).toBe('50\\%\\_a\\\\b');
    const { prisma, service } = makeService();
    await service.list('a', { search: '%' });
    expect(prisma.user.findMany.mock.calls[0][0].where.AND[1].OR[0].name.contains).toBe('\\%');
    await expect(service.list('a', { signupFrom: 'lixo' })).rejects.toThrow(BadRequestException);
  });

  it('signupTo só com data inclui o dia inteiro; com hora mantém o limite', async () => {
    const { prisma, service } = makeService();
    await service.list('a', { signupTo: '2026-12-01' });
    await service.list('a', { signupTo: '2026-12-01T10:00:00Z' });
    const bound = (i: number) => prisma.user.findMany.mock.calls[i][0].where.AND[1].createdAt;
    expect(bound(0).lt).toEqual(new Date('2026-12-02T00:00:00Z'));
    expect(bound(1).lte).toEqual(new Date('2026-12-01T10:00:00Z'));
  });

  it('cache por período, sem misturar, e a lista nunca é cacheada', async () => {
    const { prisma, service } = makeService();
    await service.getMetrics('a', 7);
    await service.getMetrics('a', 7);
    expect(prisma.subscription.groupBy).toHaveBeenCalledTimes(1);
    const m30 = await service.getMetrics('a', 30);
    expect(m30.period).toBe(30);
    expect(prisma.subscription.groupBy).toHaveBeenCalledTimes(2);
    await service.list('a', {});
    await service.list('a', {});
    expect(prisma.user.findMany).toHaveBeenCalledTimes(2);
  });

  it('lista usa select explícito sem campos sensíveis e limita a 50', async () => {
    const { prisma, service } = makeService();
    await service.list('a', { limit: 50 });
    const args = prisma.user.findMany.mock.calls[0][0];
    expect(args.take).toBe(50);
    const selected = Object.keys(args.select);
    for (const f of ['password', 'twoFactorSecret', 'token']) expect(selected).not.toContain(f);
  });
});
