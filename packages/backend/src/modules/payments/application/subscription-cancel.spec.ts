import { ConflictException } from '@nestjs/common';
import { PaymentsService } from './payments.service';

const NOW = new Date('2026-12-22T12:00:00Z');

type Row = {
  userId: string;
  tier: 'FREE' | 'PRO';
  status: 'ACTIVE' | 'CANCELED';
  expiresAt: Date | null;
  cancelAtPeriodEnd: boolean;
  canceledAt: Date | null;
  provider: string | null;
};

const row = (over: Partial<Row> = {}): Row => ({
  userId: 'u1',
  tier: 'PRO',
  status: 'ACTIVE',
  expiresAt: new Date('2027-01-10T00:00:00Z'),
  cancelAtPeriodEnd: false,
  canceledAt: null,
  provider: 'stripe',
  ...over,
});

// Banco em memória com os filtros que o serviço usa: dono, status, vigência, plano pago e valor anterior.
function setup(rows: Row[]) {
  const match = (where: any) =>
    rows.filter(
      (r) =>
        r.userId === where.userId &&
        r.status === where.status &&
        !!r.expiresAt &&
        r.expiresAt > where.expiresAt.gt &&
        r.tier !== where.plan.tier.not &&
        (r.provider === null || r.provider !== where.OR[1].provider.not) &&
        (where.cancelAtPeriodEnd === undefined || r.cancelAtPeriodEnd === where.cancelAtPeriodEnd),
    );
  const prisma: any = {
    subscription: {
      updateMany: jest.fn(async ({ where, data }) => {
        const found = match(where);
        found.forEach((r) => Object.assign(r, data));
        return { count: found.length };
      }),
      findFirst: jest.fn(async ({ where }) => {
        const [r] = match(where);
        return r
          ? {
              cancelAtPeriodEnd: r.cancelAtPeriodEnd,
              canceledAt: r.canceledAt,
              expiresAt: r.expiresAt,
            }
          : null;
      }),
    },
    auditLog: { create: jest.fn() },
  };
  prisma.$transaction = jest.fn((run) => run(prisma));
  const none = {} as never;
  const service = new PaymentsService(prisma, none, none, none, none, none, none);
  return { service, prisma };
}

describe('cancelamento de assinatura (BR-PAY-019)', () => {
  beforeEach(() => jest.useFakeTimers().setSystemTime(NOW));
  afterEach(() => jest.useRealTimers());

  it('marca o cancelamento sem encurtar o acesso, e audita uma vez só', async () => {
    const rows = [row()];
    const { service, prisma } = setup(rows);

    await service.cancelSubscription('u1', { ip: '203.0.113.7', userAgent: 'jest' });
    jest.setSystemTime(new Date('2026-12-23T12:00:00Z'));
    const again = await service.cancelSubscription('u1');

    expect(again).toEqual({
      cancelAtPeriodEnd: true,
      canceledAt: NOW,
      expiresAt: new Date('2027-01-10T00:00:00Z'),
    });
    expect(prisma.auditLog.create).toHaveBeenCalledTimes(1);
    expect(prisma.auditLog.create.mock.calls[0][0].data).toMatchObject({
      action: 'SUBSCRIPTION_CANCELED',
      ip: '203.0.113.7',
      userAgent: 'jest',
    });
  });

  it('reativar limpa a marca', async () => {
    const rows = [row({ cancelAtPeriodEnd: true, canceledAt: NOW })];
    const { service } = setup(rows);

    await expect(service.reactivateSubscription('u1')).resolves.toMatchObject({
      cancelAtPeriodEnd: false,
      canceledAt: null,
    });
  });

  it.each([
    ['plano grátis', row({ tier: 'FREE' })],
    ['teste grátis', row({ provider: 'trial' })],
    ['assinatura vencida', row({ expiresAt: new Date('2026-12-21T00:00:00Z') })],
    ['assinatura cancelada pelo sistema', row({ status: 'CANCELED' })],
    ['assinatura de outra pessoa', row({ userId: 'u2' })],
  ])('recusa %s sem escrever nada', async (_name, current) => {
    const { service, prisma } = setup([current]);

    await expect(service.cancelSubscription('u1')).rejects.toBeInstanceOf(ConflictException);
    expect(current.cancelAtPeriodEnd).toBe(false);
    expect(prisma.auditLog.create).not.toHaveBeenCalled();
  });
});
