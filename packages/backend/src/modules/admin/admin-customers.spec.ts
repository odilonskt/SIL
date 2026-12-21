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
  it.each(['metrics', 'list', 'analysis'] as const)(
    '%s exige somente ADMIN e usa RolesGuard',
    (method) => {
      const handler = AdminCustomersController.prototype[method];
      expect(Reflect.getMetadata(ROLES_KEY, handler)).toEqual(['ADMIN']);
      const guards = Reflect.getMetadata('__guards__', AdminCustomersController) as unknown[];
      expect(guards).toContain(RolesGuard);
    },
  );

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

describe('analyze: análise de um cliente (BR-ADM-003)', () => {
  const CUSTOMER = '6f1c2a3b-0000-4000-8000-000000000001';

  function makeAnalysis(user: unknown) {
    const prisma = {
      user: { findFirst: jest.fn().mockResolvedValue(user) },
      auditLog: {
        create: jest.fn().mockResolvedValue({}),
        findFirst: jest.fn().mockResolvedValue({ createdAt: new Date('2026-12-18T10:00:00Z') }),
      },
      affiliateLink: { count: jest.fn().mockResolvedValueOnce(12).mockResolvedValueOnce(4) },
      affiliateLinkClick: { count: jest.fn().mockResolvedValue(57) },
      salesPost: {
        count: jest.fn().mockResolvedValueOnce(9).mockResolvedValueOnce(1).mockResolvedValueOnce(2),
      },
      campaign: { count: jest.fn().mockResolvedValueOnce(3).mockResolvedValueOnce(1) },
      socialConnection: { count: jest.fn().mockResolvedValue(2) },
      aiGeneration: { count: jest.fn().mockResolvedValue(8) },
      chatUsage: { count: jest.fn().mockResolvedValue(15) },
      canvasAiSuggestionUsage: { count: jest.fn().mockResolvedValue(2) },
      canvasDesign: { count: jest.fn().mockResolvedValue(5) },
      supportTicket: { count: jest.fn().mockResolvedValueOnce(1).mockResolvedValueOnce(3) },
    };
    const service = new AdminCustomersService(prisma as never, { get: () => 60 } as never);
    return { prisma, service };
  }

  const customer = (subscription: unknown) => ({
    id: CUSTOMER,
    name: 'Cliente Teste',
    email: 'cliente@example.com',
    isActive: true,
    emailVerifiedAt: new Date('2026-12-01T00:00:00Z'),
    twoFactorEnabled: false,
    createdAt: new Date('2026-12-01T00:00:00Z'),
    subscription,
  });
  const future = () => new Date(Date.now() + 3 * 864e5);

  it('só cliente (role USER): staff ou id inexistente dá 404 e não grava auditoria', async () => {
    const { prisma, service } = makeAnalysis(null);
    await expect(service.analyze('admin-1', CUSTOMER)).rejects.toMatchObject({
      response: { code: 'CUSTOMER_NOT_FOUND' },
    });
    expect(prisma.user.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: CUSTOMER, role: 'USER' } }),
    );
    expect(prisma.auditLog.create).not.toHaveBeenCalled();
  });

  it('audita a consulta com o id do cliente e o período, nunca o nome ou o e-mail', async () => {
    const sub = { status: 'ACTIVE', expiresAt: future(), provider: 'trial', plan: { tier: 'PRO' } };
    const { prisma, service } = makeAnalysis(customer(sub));

    await service.analyze('admin-1', CUSTOMER, 7, { ip: '10.0.0.1', userAgent: 'jest' });

    expect(prisma.auditLog.create).toHaveBeenCalledWith({
      data: {
        action: 'CUSTOMER_ANALYSIS_VIEWED',
        entity: 'CustomerMetrics',
        entityId: `customer=${CUSTOMER};period=7`,
        userId: 'admin-1',
        ip: '10.0.0.1',
        userAgent: 'jest',
      },
    });
  });

  it('devolve plano (com o teste grátis), último login e contagens de uso escopadas pelo cliente', async () => {
    const sub = { status: 'ACTIVE', expiresAt: future(), provider: 'trial', plan: { tier: 'PRO' } };
    const { prisma, service } = makeAnalysis(customer(sub));

    const res = await service.analyze('admin-1', CUSTOMER, 30);

    expect(res.customer).toMatchObject({
      id: CUSTOMER,
      emailVerified: true,
      twoFactorEnabled: false,
      lastLoginAt: new Date('2026-12-18T10:00:00Z'),
    });
    expect(res.plan).toMatchObject({ tier: 'PRO', trial: true, valid: true, status: 'ACTIVE' });
    expect(res.usage).toEqual({
      affiliateLinks: { total: 12, inPeriod: 4 },
      clicksInPeriod: 57,
      publicationsInPeriod: { sent: 9, failed: 1, scheduled: 2 },
      campaigns: { total: 3, active: 1 },
      activeConnections: 2,
      aiInPeriod: { text: 8, chat: 15, canvas: 2 },
      canvasDesigns: 5,
      supportTickets: { open: 1, total: 3 },
    });
    // Cliques só dos links do cliente, desde o início do período.
    const clickWhere = prisma.affiliateLinkClick.count.mock.calls[0][0].where;
    expect(clickWhere.affiliateLink).toEqual({ userId: CUSTOMER });
    const days = (Date.now() - clickWhere.createdAt.gte.getTime()) / 864e5;
    expect(Math.round(days)).toBe(30);
    // Último login vem só dos eventos de login do próprio cliente.
    expect(prisma.auditLog.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: CUSTOMER, entity: 'User', action: { in: ['LOGIN', 'NEW_DEVICE_LOGIN'] } },
      }),
    );
  });

  it('plano vencido não vale; FREE vindo do teste não é teste; sem assinatura = sem plano', async () => {
    const past = new Date(Date.now() - 864e5);
    const expired = makeAnalysis(
      customer({ status: 'ACTIVE', expiresAt: past, provider: 'stripe', plan: { tier: 'PRO' } }),
    );
    expect((await expired.service.analyze('a', CUSTOMER)).plan).toMatchObject({
      valid: false,
      trial: false,
    });

    const backToFree = makeAnalysis(
      customer({ status: 'ACTIVE', expiresAt: null, provider: 'trial', plan: { tier: 'FREE' } }),
    );
    expect((await backToFree.service.analyze('a', CUSTOMER)).plan).toMatchObject({
      tier: 'FREE',
      trial: false,
      valid: true,
    });

    const none = makeAnalysis(customer(null));
    expect((await none.service.analyze('a', CUSTOMER)).plan).toEqual({
      tier: null,
      status: null,
      expiresAt: null,
      trial: false,
      valid: false,
    });
  });
});
