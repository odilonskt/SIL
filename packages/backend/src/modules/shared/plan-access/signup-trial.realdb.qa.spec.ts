// QA com banco REAL (migrations aplicadas e seed rodado). Só roda com QA_REAL_DB_URL apontando para um Postgres descartável:
//   QA_REAL_DB_URL=postgresql://postgres@127.0.0.1:54329/postgres yarn test signup-trial.realdb
import type { ConfigService } from '@nestjs/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../../../../generated/prisma/client';
import type { PrismaService } from '../prisma/prisma.service';
import { PlanAccessService } from './plan-access.service';

const url = process.env.QA_REAL_DB_URL;
const d = url ? describe : describe.skip;
const DAY = 24 * 60 * 60 * 1000;

d('teste grátis do cadastro, BR-PAY-022 (banco real)', () => {
  let prisma: PrismaClient;
  const tag = `qa-trial-${Date.now()}`;
  let seq = 0;
  const created: string[] = [];

  const service = (days: number | undefined) =>
    new PlanAccessService(
      prisma as unknown as PrismaService,
      { get: (key: string) => (key === 'SIGNUP_TRIAL_DAYS' ? days : undefined) } as ConfigService,
    );
  const mkUser = async () => {
    const user = await prisma.user.create({
      data: { name: `${tag}-${seq}`, email: `${tag}-${seq++}@qa.test` },
    });
    created.push(user.id);
    return user;
  };
  const subOf = (userId: string) =>
    prisma.subscription.findUniqueOrThrow({
      where: { userId },
      include: { plan: { select: { tier: true, billingCycle: true } } },
    });

  beforeAll(() => {
    prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
  });
  afterAll(async () => {
    await prisma.user.deleteMany({ where: { id: { in: created } } });
    await prisma.$disconnect();
  });

  it('conta nova entra no Profissional mensal por 7 dias, com automação liberada', async () => {
    const user = await mkUser();
    const before = Date.now();

    await service(7).assignFreePlan(user.id);

    const sub = await subOf(user.id);
    expect(sub.plan).toEqual({ tier: 'PRO', billingCycle: 'MONTHLY' });
    expect(sub.status).toBe('ACTIVE');
    expect(sub.provider).toBe('trial');
    expect(sub.expiresAt!.getTime() - sub.startedAt!.getTime()).toBe(7 * DAY);
    expect(sub.startedAt!.getTime()).toBeGreaterThanOrEqual(before);
    await expect(service(7).hasAutomationAccess(user.id)).resolves.toBe(true);
  });

  it('o teste é um só: chamar de novo não renova nem troca a assinatura', async () => {
    const user = await mkUser();
    await service(7).assignFreePlan(user.id);
    const first = await subOf(user.id);

    await service(30).assignFreePlan(user.id);

    const second = await subOf(user.id);
    expect(second.expiresAt).toEqual(first.expiresAt);
    expect(second.planId).toBe(first.planId);
  });

  it('no vencimento volta ao FREE sem vencimento e perde a automação', async () => {
    const user = await mkUser();
    await service(7).assignFreePlan(user.id);

    const { expired } = await service(7).expireOverdueSubscriptions(new Date(Date.now() + 8 * DAY));

    expect(expired).toBeGreaterThanOrEqual(1);
    const sub = await subOf(user.id);
    expect(sub.plan.tier).toBe('FREE');
    expect(sub.status).toBe('ACTIVE');
    expect(sub.expiresAt).toBeNull();
    await expect(service(7).hasAutomationAccess(user.id)).resolves.toBe(false);
  });

  it('com 0 dias: conta nova entra direto no FREE', async () => {
    const user = await mkUser();

    await service(0).assignFreePlan(user.id);

    const sub = await subOf(user.id);
    expect(sub.plan.tier).toBe('FREE');
    expect(sub.expiresAt).toBeNull();
    expect(sub.provider).toBeNull();
  });
});
