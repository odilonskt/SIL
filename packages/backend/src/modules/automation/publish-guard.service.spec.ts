import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../shared/prisma/prisma.service';
import { PublishGuardService } from './publish-guard.service';

const U1 = 'user-1';
const NOW = new Date('2026-11-07T10:00:00.000Z');
const at = (hhmm: string) => new Date(`2026-11-07T${hhmm}:00.000Z`);
const TARGETS = [{ id: 'conn-a', label: 'Canal A' }];

type Row = { connectionId: string; salesPost: { scheduledAt: Date | null; createdAt: Date } };
const slot = (connectionId: string, scheduledAt: Date | null, createdAt = NOW): Row => ({
  connectionId,
  salesPost: { scheduledAt, createdAt },
});

function build(rows: Row[] = [], config: Record<string, number> = {}) {
  const findMany = jest.fn().mockResolvedValue(rows);
  const db = { salesPostTarget: { findMany } } as unknown as Pick<PrismaService, 'salesPostTarget'>;
  const configService = {
    get: jest.fn((key: string, def: number) => config[key] ?? def),
  } as unknown as ConfigService;
  return { guard: new PublishGuardService(configService), db, findMany };
}

async function caught(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    return error as { getStatus(): number; getResponse(): Record<string, unknown> };
  }
  return undefined;
}

describe('PublishGuardService.assertNoDuplicate (#208)', () => {
  it('mesmo produto no mesmo canal na janela -> 409 DUPLICATE_POST com o canal', async () => {
    const { guard, db } = build([slot('conn-a', null, at('08:00'))]);

    const error = await caught(
      guard.assertNoDuplicate(db, {
        userId: U1,
        affiliateLinkId: 'link-1',
        targets: TARGETS,
        now: NOW,
      }),
    );

    expect(error?.getStatus()).toBe(409);
    expect(error?.getResponse()).toMatchObject({
      code: 'DUPLICATE_POST',
      duplicates: [{ connectionId: 'conn-a', label: 'Canal A', lastAt: at('08:00').toISOString() }],
    });
  });

  it('sem registros na janela (ou em outro canal) não há conflito', async () => {
    const { guard, db } = build([]);
    await expect(
      guard.assertNoDuplicate(db, {
        userId: U1,
        affiliateLinkId: 'link-1',
        targets: TARGETS,
        now: NOW,
      }),
    ).resolves.toBeUndefined();
  });

  it('a consulta é escopada: usuário, link, só SCHEDULED/ASSISTED/SENT, canais pedidos e janela configurável', async () => {
    const { guard, db, findMany } = build([], { COMPOSER_DEDUPE_WINDOW_HOURS: 6 });

    await guard.assertNoDuplicate(db, {
      userId: U1,
      affiliateLinkId: 'link-1',
      targets: TARGETS,
      now: NOW,
    });

    const since = new Date(NOW.getTime() - 6 * 3_600_000);
    expect(findMany.mock.calls[0][0].where).toEqual({
      connectionId: { in: ['conn-a'] },
      status: { in: ['SCHEDULED', 'ASSISTED', 'SENT'] },
      salesPost: {
        userId: U1,
        affiliateLinkId: 'link-1',
        OR: [{ scheduledAt: { gte: since } }, { scheduledAt: null, createdAt: { gte: since } }],
      },
    });
  });
});

describe('PublishGuardService.assertCadence (#208)', () => {
  const run = (rows: Row[], when: Date, targets = TARGETS) => {
    const { guard, db } = build(rows);
    return caught(guard.assertCadence(db, { userId: U1, targets, when }));
  };

  it('post há 5 minutos e intervalo 15: 429 com a próxima janela 10 minutos à frente', async () => {
    const error = await run([slot('conn-a', null, at('09:55'))], NOW);

    expect(error?.getStatus()).toBe(429);
    expect(error?.getResponse()).toMatchObject({
      code: 'CADENCE_TOO_SOON',
      minIntervalMinutes: 15,
      nextAvailableAt: at('10:10').toISOString(),
      connectionIds: ['conn-a'],
    });
  });

  it('agendamento às 10:00 e pedido às 10:05: próxima janela 10:15', async () => {
    const error = await run([slot('conn-a', at('10:00'))], at('10:05'));
    expect(error?.getResponse()).toMatchObject({ nextAvailableAt: at('10:15').toISOString() });
  });

  it('agendamentos às 10:00 e 10:15 e pedido 10:02: pula os dois e sugere 10:30', async () => {
    const error = await run(
      [slot('conn-a', at('10:15')), slot('conn-a', at('10:00'))],
      at('10:02'),
    );
    expect(error?.getResponse()).toMatchObject({ nextAvailableAt: at('10:30').toISOString() });
  });

  it('agendamento logo DEPOIS do horário pedido também conflita', async () => {
    const error = await run([slot('conn-a', at('10:10'))], at('10:00'));
    expect(error?.getResponse()).toMatchObject({ nextAvailableAt: at('10:25').toISOString() });
  });

  it('exatamente no intervalo mínimo é permitido; sem posts próximos também', async () => {
    // O banco só devolve posts a MENOS do intervalo (filtro `gt`), então "exatamente 15 min" nem volta.
    expect(await run([], at('10:15'))).toBeUndefined();
    expect(await run([slot('conn-a', at('10:00'))], at('10:15'))).toBeUndefined();
  });

  it('com vários canais, a próxima janela serve a todos e só os conflitantes são listados', async () => {
    const targets = [...TARGETS, { id: 'conn-b', label: 'Canal B' }];
    const error = await run(
      [slot('conn-a', at('10:00')), slot('conn-b', at('10:10'))],
      at('10:05'),
      targets,
    );
    expect(error?.getResponse()).toMatchObject({
      nextAvailableAt: at('10:25').toISOString(),
      connectionIds: ['conn-a', 'conn-b'],
    });
  });

  it('a consulta só considera SCHEDULED/ASSISTED/SENT do usuário nos canais pedidos, a partir de when - intervalo', async () => {
    const { guard, db, findMany } = build([], { COMPOSER_MIN_CHANNEL_INTERVAL_MINUTES: 30 });

    await guard.assertCadence(db, { userId: U1, targets: TARGETS, when: NOW });

    const from = new Date(NOW.getTime() - 30 * 60_000);
    expect(findMany.mock.calls[0][0].where).toEqual({
      connectionId: { in: ['conn-a'] },
      status: { in: ['SCHEDULED', 'ASSISTED', 'SENT'] },
      salesPost: {
        userId: U1,
        OR: [{ scheduledAt: { gt: from } }, { scheduledAt: null, createdAt: { gt: from } }],
      },
    });
  });
});

describe('PublishGuardService: ritmo por canal (#478)', () => {
  const T2 = [
    { id: 'conn-a', label: 'A' },
    { id: 'conn-b', label: 'B' },
  ];
  function buildPacing(rows: Row[], counts: { connectionId: string; n: number }[]) {
    const base = build(rows);
    const groupBy = jest
      .fn()
      .mockResolvedValue(
        counts.map((c) => ({ connectionId: c.connectionId, _count: { _all: c.n } })),
      );
    const db = { salesPostTarget: { findMany: base.findMany, groupBy } } as never;
    return { ...base, db, groupBy };
  }

  it('assertDailyCap: canal com posts >= teto nas 24h -> 429 DAILY_CAP_REACHED só com ele', async () => {
    const { guard, db } = buildPacing(
      [],
      [
        { connectionId: 'conn-a', n: 5 },
        { connectionId: 'conn-b', n: 4 },
      ],
    );

    const error = await caught(
      guard.assertDailyCap(db, { userId: U1, targets: T2, when: NOW, maxPostsPerDay: 5 }),
    );

    expect(error?.getStatus()).toBe(429);
    expect(error?.getResponse()).toMatchObject({
      code: 'DAILY_CAP_REACHED',
      maxPostsPerDay: 5,
      connectionIds: ['conn-a'],
    });
  });

  it('assertDailyCap: sem teto (null) não consulta nada; abaixo do teto passa', async () => {
    const { guard, db, groupBy } = buildPacing([], [{ connectionId: 'conn-a', n: 2 }]);

    await expect(
      guard.assertDailyCap(db, { userId: U1, targets: T2, when: NOW, maxPostsPerDay: null }),
    ).resolves.toBeUndefined();
    expect(groupBy).not.toHaveBeenCalled();
    await expect(
      guard.assertDailyCap(db, { userId: U1, targets: T2, when: NOW, maxPostsPerDay: 3 }),
    ).resolves.toBeUndefined();
  });

  it('assertDailyCap: teto 0 bloqueia todos os alvos, mesmo sem posts nas 24h', async () => {
    const { guard, db } = buildPacing([], []);

    const error = await caught(
      guard.assertDailyCap(db, { userId: U1, targets: T2, when: NOW, maxPostsPerDay: 0 }),
    );

    expect(error?.getResponse()).toMatchObject({
      code: 'DAILY_CAP_REACHED',
      connectionIds: T2.map((target) => target.id),
    });
  });

  it('a contagem do dia é escopada pelo dono e conta só posts que ocupam canal', async () => {
    const { guard, db, groupBy } = buildPacing([], []);

    await guard.assertDailyCap(db, { userId: U1, targets: T2, when: NOW, maxPostsPerDay: 3 });

    const where = groupBy.mock.calls[0][0].where;
    expect(where.salesPost.userId).toBe(U1);
    expect(where.status.in).toEqual(['SCHEDULED', 'ASSISTED', 'SENT']);
    expect(where.connectionId.in).toEqual(['conn-a', 'conn-b']);
  });

  it('assertCadence: o intervalo do plano vence o padrão do ambiente', async () => {
    const rows = [slot('conn-a', at('09:30'))];

    // 30 min depois do último post: o padrão (15) libera, o do plano (60) bloqueia.
    const loose = build(rows);
    await expect(
      loose.guard.assertCadence(loose.db, { userId: U1, targets: TARGETS, when: NOW }),
    ).resolves.toBeUndefined();

    const strict = build(rows);
    const error = await caught(
      strict.guard.assertCadence(strict.db, {
        userId: U1,
        targets: TARGETS,
        when: NOW,
        minIntervalMinutes: 60,
      }),
    );
    expect(error?.getResponse()).toMatchObject({
      code: 'CADENCE_TOO_SOON',
      minIntervalMinutes: 60,
      nextAvailableAt: at('10:30').toISOString(),
    });
  });

  it('blockedChannels: devolve o motivo por canal sem lançar (teto vence o intervalo)', async () => {
    const { guard, db } = buildPacing(
      [slot('conn-a', at('09:55')), slot('conn-b', at('09:58'))],
      [{ connectionId: 'conn-a', n: 9 }],
    );

    const blocked = await guard.blockedChannels(db, {
      userId: U1,
      targets: T2,
      when: NOW,
      maxPostsPerDay: 9,
    });

    expect(Object.fromEntries(blocked)).toEqual({
      'conn-a': 'DAILY_CAP_REACHED',
      'conn-b': 'CADENCE_TOO_SOON',
    });
  });

  it('blockedChannels: canal livre não aparece', async () => {
    const { guard, db } = buildPacing([], []);

    const blocked = await guard.blockedChannels(db, {
      userId: U1,
      targets: T2,
      when: NOW,
      maxPostsPerDay: 9,
    });

    expect(blocked.size).toBe(0);
  });
});

describe('PublishGuardService.assertDailyCap com includeLater (reservas posteriores)', () => {
  const T1 = [{ id: 'conn-a', label: 'A' }];
  const params = (when: Date, max = 1) => ({
    userId: U1,
    targets: T1,
    when,
    maxPostsPerDay: max,
    includeLater: true,
  });

  it('teto 1: já há 12:00 e agenda 10:00 -> 429 (a janela de 24h das 12:00 estouraria)', async () => {
    const { guard, db, findMany } = build([slot('conn-a', at('12:00'))]);
    const error = await caught(guard.assertDailyCap(db, params(at('10:00'))));
    expect(error?.getStatus()).toBe(429);
    expect(error?.getResponse()).toMatchObject({
      code: 'DAILY_CAP_REACHED',
      connectionIds: ['conn-a'],
    });
    expect(findMany.mock.calls[0][0].where.salesPost.userId).toBe(U1);
  });

  it('reserva posterior a mais de 24h do novo post não conta', async () => {
    const later = new Date(at('10:00').getTime() + 25 * 3_600_000);
    const { guard, db } = build([slot('conn-a', later)]);
    await expect(guard.assertDailyCap(db, params(at('10:00')))).resolves.toBeUndefined();
  });

  it('teto 2 com uma reserva posterior: ainda cabe; com duas, não', async () => {
    const one = build([slot('conn-a', at('12:00'))]);
    await expect(one.guard.assertDailyCap(one.db, params(at('10:00'), 2))).resolves.toBeUndefined();
    const two = build([slot('conn-a', at('12:00')), slot('conn-a', at('13:00'))]);
    expect(
      (await caught(two.guard.assertDailyCap(two.db, params(at('10:00'), 2))))?.getStatus(),
    ).toBe(429);
  });
});
