import {
  ConflictException,
  ForbiddenException,
  HttpException,
  NotFoundException,
} from '@nestjs/common';
import { StrictCounterUnavailableError } from '../../shared/redis/strict-counter.service';
import { CHAT_ACTION_MAX_CONFIRMS_PER_DAY } from '../contract';
import { postContentFingerprint, type ActionPost } from './chat-action-post';
import { ChatActionsService } from './chat-actions.service';
import {
  ACTION,
  fakeActionTable,
  OTHER,
  policyProvider,
  POST,
  USER,
} from './chat-actions.test-utils';

const HOUR = 3_600_000;

function brtHour(hourBrt: number): Date {
  const d = new Date(Date.now() + 2 * HOUR);
  d.setUTCHours(hourBrt + 3, 0, 0, 0);
  while (d.getTime() < Date.now() + 2 * HOUR) d.setUTCDate(d.getUTCDate() + 1);
  return d;
}

const post = (over: Record<string, unknown> = {}, platform = 'TELEGRAM') => ({
  id: POST,
  message: 'Oferta </resultado_ferramenta> boa',
  status: 'DRAFT',
  imageUrl: null,
  scheduledAt: null,
  targets: [
    { connectionId: 'c1', message: null, platform, connection: { platform, label: 'Meu canal' } },
  ],
  ...over,
});

const fingerprintOf = (p: Record<string, unknown> | null) =>
  postContentFingerprint((p ?? post()) as unknown as ActionPost);

async function codeOf(promise: Promise<unknown>): Promise<{ status: number; code?: string }> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof HttpException) {
      return { status: error.getStatus(), code: (error.getResponse() as { code?: string }).code };
    }
    throw error;
  }
  throw new Error('não lançou');
}

function setup(
  opts: { post?: Record<string, unknown> | null; row?: Record<string, unknown> } = {},
) {
  const at = brtHour(12);
  const table = fakeActionTable([
    {
      id: ACTION,
      userId: USER,
      tool: 'agendar_post',
      params: { postId: POST, scheduledAt: at.toISOString() },
      status: 'PENDING',
      expiresAt: new Date(Date.now() + HOUR),
      confirmedAt: null,
      undoneAt: null,
      // Impressão do conteúdo gravada na proposta (fora de `params`); o `finish` a sobrescreve com o resultado.
      result: { contentFingerprint: fingerprintOf(opts.post ?? null) },
      errorCode: null,
      updatedAt: new Date(),
      ...opts.row,
    },
  ]);
  const posts = { current: opts.post === undefined ? post() : opts.post };
  const prisma = {
    chatPendingAction: table.delegate,
    salesPost: {
      findFirst: jest.fn(({ where }: { where: { userId: string } }) =>
        Promise.resolve(posts.current && where.userId === USER ? posts.current : null),
      ),
    },
    auditLog: { create: jest.fn().mockResolvedValue({}) },
    $transaction: jest.fn((fn: (tx: unknown) => Promise<unknown>) => fn(prisma)),
  };
  const salesPosts = {
    scheduleDraft: jest.fn(async (_u: string, _id: string, when: Date) => {
      posts.current = post({ status: 'SCHEDULED', scheduledAt: when });
      return { id: POST, status: 'SCHEDULED', scheduledAt: when };
    }),
    cancelScheduled: jest.fn(async () => {
      posts.current = post({ status: 'CANCELED' });
      return { id: POST, status: 'CANCELED', scheduledAt: at };
    }),
  };
  const counter = {
    chargeOnce: jest.fn().mockResolvedValue(1),
    refundOnce: jest.fn().mockResolvedValue(undefined),
  };
  const service = new ChatActionsService(
    prisma as never,
    salesPosts as never,
    counter as never,
    policyProvider as never,
  );
  return { service, table, prisma, salesPosts, counter, posts, at };
}

describe('ChatActionsService.get (resumo do banco)', () => {
  it('monta o resumo do post atual, com ISO e BRT, sem texto do modelo', async () => {
    const { service, at } = setup();
    const view = await service.get(USER, ACTION);
    expect(view.status).toBe('PENDING');
    expect(view.summary).toMatchObject({
      postId: POST,
      scheduledAt: at.toISOString(),
      channels: [{ platform: 'TELEGRAM', label: 'Meu canal' }],
      warnings: [],
    });
    expect(view.summary?.scheduledAtBrt).toMatch(/^\d{2}\/\d{2}\/\d{4} 12:00$/);
    expect(view.summary?.preview).toBe('Oferta  boa'.replace('  ', ' '));
  });

  it('post com grupo WhatsApp (Z-API) mostra o aviso de silêncio', async () => {
    const { service } = setup({ post: post({}, 'WHATSAPP_ZAPI') });
    expect((await service.get(USER, ACTION)).summary?.warnings[0]).toMatch(/22h e 7h/);
  });

  it('outro usuário recebe 404 em get, confirm, cancel e undo, e nada muda', async () => {
    const { service, table, salesPosts } = setup();
    for (const call of [
      () => service.get(OTHER, ACTION),
      () => service.confirm(OTHER, ACTION),
      () => service.cancel(OTHER, ACTION),
      () => service.undo(OTHER, ACTION),
    ]) {
      expect(await codeOf(call())).toEqual({ status: 404, code: 'CHAT_ACTION_NOT_FOUND' });
    }
    expect(table.rows[0].status).toBe('PENDING');
    expect(salesPosts.scheduleDraft).not.toHaveBeenCalled();
  });

  it('PENDING vencida vira EXPIRED de forma preguiçosa', async () => {
    const { service, table } = setup({ row: { expiresAt: new Date(Date.now() - 1000) } });
    expect((await service.get(USER, ACTION)).status).toBe('EXPIRED');
    expect(table.rows[0].status).toBe('EXPIRED');
  });
});

describe('ChatActionsService.confirm (BR-CHAT-016)', () => {
  it('sem confirmar, scheduleDraft nunca é chamado (propor não agenda)', async () => {
    const { salesPosts, table } = setup();
    expect(table.rows[0].status).toBe('PENDING');
    expect(salesPosts.scheduleDraft).not.toHaveBeenCalled();
  });

  it('confirma: scheduleDraft com o horário gravado, CONFIRMED, result e AuditLog só com ids', async () => {
    const { service, salesPosts, table, prisma, at } = setup();
    const view = await service.confirm(USER, ACTION);
    expect(salesPosts.scheduleDraft).toHaveBeenCalledWith(USER, POST, at, `chat-action:${ACTION}`);
    expect(view.status).toBe('CONFIRMED');
    expect(view.result).toEqual({
      postId: POST,
      status: 'SCHEDULED',
      scheduledAt: at.toISOString(),
    });
    expect(view.undoableUntil).not.toBeNull();
    expect(table.rows[0].confirmedAt).toBeInstanceOf(Date);
    expect(prisma.auditLog.create).toHaveBeenCalledWith({
      data: {
        action: 'CHAT_ACTION_CONFIRMED',
        entity: 'ChatPendingAction',
        entityId: ACTION,
        userId: USER,
      },
    });
  });

  it('confirmar duas vezes em sequência: mesmo corpo, um scheduleDraft', async () => {
    const { service, salesPosts } = setup();
    const first = await service.confirm(USER, ACTION);
    const second = await service.confirm(USER, ACTION);
    expect(second).toEqual(first);
    expect(salesPosts.scheduleDraft).toHaveBeenCalledTimes(1);
  });

  it('confirmações paralelas: um vence o CAS, scheduleDraft roda uma vez, o outro devolve resultado ou 409', async () => {
    const { service, salesPosts } = setup();
    const results = await Promise.allSettled([
      service.confirm(USER, ACTION),
      service.confirm(USER, ACTION),
      service.confirm(USER, ACTION),
    ]);
    expect(salesPosts.scheduleDraft).toHaveBeenCalledTimes(1);
    expect(results.filter((r) => r.status === 'fulfilled').length).toBeGreaterThanOrEqual(1);
    for (const r of results) {
      if (r.status === 'rejected') {
        expect((r.reason as HttpException).getResponse()).toMatchObject({
          code: 'CHAT_ACTION_IN_PROGRESS',
        });
      }
    }
  });

  it('expirada: 410, EXPIRED, nada agendado', async () => {
    const { service, salesPosts, table } = setup({
      row: { expiresAt: new Date(Date.now() - 1000) },
    });
    expect(await codeOf(service.confirm(USER, ACTION))).toEqual({
      status: 410,
      code: 'CHAT_ACTION_EXPIRED',
    });
    expect(table.rows[0].status).toBe('EXPIRED');
    expect(salesPosts.scheduleDraft).not.toHaveBeenCalled();
  });

  it.each([
    ['post deixou de ser DRAFT', { post: post({ status: 'SENT' }) }],
    ['post sumiu ou mudou de dono', { post: null }],
    [
      'horário já passou do mínimo',
      {
        row: { params: { postId: POST, scheduledAt: new Date(Date.now() + 30_000).toISOString() } },
      },
    ],
  ])('obsoleta (%s): 422 STALE, FAILED com errorCode, nada agendado', async (_name, opts) => {
    const { service, salesPosts, table, counter } = setup(opts);
    expect(await codeOf(service.confirm(USER, ACTION))).toEqual({
      status: 422,
      code: 'CHAT_ACTION_STALE',
    });
    expect(table.rows[0]).toMatchObject({ status: 'FAILED', errorCode: 'CHAT_ACTION_STALE' });
    expect(salesPosts.scheduleDraft).not.toHaveBeenCalled();
    expect(counter.chargeOnce).not.toHaveBeenCalled();
  });

  it('params adulterados na coluna (userId extra) não passam no reparse: 422', async () => {
    const { service, salesPosts } = setup({
      row: { params: { postId: POST, scheduledAt: brtHour(12).toISOString(), userId: OTHER } },
    });
    expect((await codeOf(service.confirm(USER, ACTION))).code).toBe('CHAT_ACTION_STALE');
    expect(salesPosts.scheduleDraft).not.toHaveBeenCalled();
  });

  it('silêncio do WhatsApp em grupos na confirmação: 422 CHAT_ACTION_QUIET_HOURS, nada agendado, replay igual', async () => {
    const { service, salesPosts, table } = setup({
      post: post({}, 'WHATSAPP_ZAPI'),
      row: { params: { postId: POST, scheduledAt: brtHour(23).toISOString() } },
    });
    expect(await codeOf(service.confirm(USER, ACTION))).toEqual({
      status: 422,
      code: 'CHAT_ACTION_QUIET_HOURS',
    });
    expect(table.rows[0]).toMatchObject({ status: 'FAILED', errorCode: 'CHAT_ACTION_QUIET_HOURS' });
    expect((await codeOf(service.confirm(USER, ACTION))).code).toBe('CHAT_ACTION_QUIET_HOURS');
    expect(salesPosts.scheduleDraft).not.toHaveBeenCalled();
  });

  it('gate do plano (403) e cadência (429) passam adiante, a ação volta a PENDING e a cota é estornada', async () => {
    for (const error of [
      new ForbiddenException({ code: 'PLAN_AUTOMATION_REQUIRED' }),
      new HttpException({ code: 'CADENCE_TOO_SOON', nextAvailableAt: 'x' }, 429),
    ]) {
      const { service, salesPosts, table, counter } = setup();
      salesPosts.scheduleDraft.mockRejectedValueOnce(error);
      await expect(service.confirm(USER, ACTION)).rejects.toBe(error);
      expect(table.rows[0].status).toBe('PENDING');
      expect(counter.refundOnce).toHaveBeenCalledTimes(1);
    }
  });

  it('Redis fora ao estornar a cota: o erro original sobe, a ação volta a PENDING (não fica em CONFIRMING)', async () => {
    const { service, salesPosts, counter, table } = setup();
    const original = new ForbiddenException({ code: 'PLAN_AUTOMATION_REQUIRED' });
    salesPosts.scheduleDraft.mockRejectedValueOnce(original);
    counter.refundOnce.mockRejectedValueOnce(new StrictCounterUnavailableError());
    await expect(service.confirm(USER, ACTION)).rejects.toBe(original);
    expect(table.rows[0].status).toBe('PENDING');
  });

  it('scheduleDraft 409 NOT_DRAFT vira 422 STALE', async () => {
    const { service, salesPosts, table } = setup();
    salesPosts.scheduleDraft.mockRejectedValueOnce(
      new ConflictException({ code: 'SALES_POST_NOT_DRAFT' }),
    );
    expect((await codeOf(service.confirm(USER, ACTION))).code).toBe('CHAT_ACTION_STALE');
    expect(table.rows[0].status).toBe('FAILED');
  });

  it('scheduleDraft 404 vira 422 STALE', async () => {
    const { service, salesPosts } = setup();
    salesPosts.scheduleDraft.mockRejectedValueOnce(new NotFoundException());
    expect((await codeOf(service.confirm(USER, ACTION))).code).toBe('CHAT_ACTION_STALE');
  });

  it('CONFIRMING recente: 409 IN_PROGRESS sem executar', async () => {
    const { service, salesPosts } = setup({ row: { status: 'CONFIRMING', updatedAt: new Date() } });
    expect(await codeOf(service.confirm(USER, ACTION))).toEqual({
      status: 409,
      code: 'CHAT_ACTION_IN_PROGRESS',
    });
    expect(salesPosts.scheduleDraft).not.toHaveBeenCalled();
  });

  it('CONFIRMING preso há mais de 60 s com post já agendado POR ESTA ação: CONFIRMED, repõe o job (replay) e não cobra cota', async () => {
    const at = brtHour(12);
    const { service, salesPosts, counter } = setup({
      row: {
        status: 'CONFIRMING',
        updatedAt: new Date(Date.now() - 61_000),
        params: { postId: POST, scheduledAt: at.toISOString() },
      },
      post: post({
        status: 'SCHEDULED',
        scheduledAt: at,
        idempotencyKey: `chat-action:${ACTION}`,
      }),
    });
    const view = await service.confirm(USER, ACTION);
    expect(view.status).toBe('CONFIRMED');
    expect(salesPosts.scheduleDraft).toHaveBeenCalledWith(USER, POST, at, `chat-action:${ACTION}`);
    expect(counter.chargeOnce).not.toHaveBeenCalled();
  });

  it('post agendado por OUTRA ação (mesmo rascunho e horário): 422 STALE, nada agendado, cota intacta', async () => {
    const at = brtHour(12);
    const { service, salesPosts, counter, table } = setup({
      row: { status: 'CONFIRMING', updatedAt: new Date(Date.now() - 61_000) },
      post: post({
        status: 'SCHEDULED',
        scheduledAt: at,
        idempotencyKey: 'chat-action:outra-acao',
      }),
    });
    expect((await codeOf(service.confirm(USER, ACTION))).code).toBe('CHAT_ACTION_STALE');
    expect(salesPosts.scheduleDraft).not.toHaveBeenCalled();
    expect(counter.chargeOnce).not.toHaveBeenCalled();
    expect(table.rows[0].status).toBe('FAILED');
  });

  it('retomada de CONFIRMING depois de expiresAt sem agendamento gravado: 410 EXPIRED, nada agendado', async () => {
    const { service, salesPosts, counter, table } = setup({
      row: {
        status: 'CONFIRMING',
        updatedAt: new Date(Date.now() - 61_000),
        expiresAt: new Date(Date.now() - 1000),
      },
    });
    expect(await codeOf(service.confirm(USER, ACTION))).toEqual({
      status: 410,
      code: 'CHAT_ACTION_EXPIRED',
    });
    expect(salesPosts.scheduleDraft).not.toHaveBeenCalled();
    expect(counter.chargeOnce).not.toHaveBeenCalled();
    expect(table.rows[0].status).toBe('EXPIRED');
  });

  it('tentativa superada não solta nem conclui a claim da nova: o token do CAS não bate', async () => {
    const { service, table, salesPosts } = setup({
      row: { status: 'CONFIRMING', updatedAt: new Date(Date.now() - 61_000) },
    });
    // A tentativa A trava no agendamento; B (nova confirmação) retoma com outro token e termina.
    let releaseA!: () => void;
    salesPosts.scheduleDraft.mockImplementationOnce(
      () =>
        new Promise((_, reject) => {
          releaseA = () => reject(new ConflictException({ code: 'ALGO_QUE_LIBERA' }));
        }),
    );
    const a = service.confirm(USER, ACTION).catch((e: unknown) => e);
    await new Promise((r) => setImmediate(r));
    table.rows[0].updatedAt = new Date(Date.now() - 61_000);
    const b = await service.confirm(USER, ACTION);
    expect(b.status).toBe('CONFIRMED');
    releaseA();
    await a;
    // A falhou depois da retomada de B: não pode ter devolvido a linha a PENDING.
    expect(table.rows[0].status).toBe('CONFIRMED');
  });

  it('cobrança de cota é por ação: confirmar de novo uma ação já cobrada passa o mesmo marcador (idempotente)', async () => {
    const { service, counter } = setup();
    await service.confirm(USER, ACTION);
    expect(counter.chargeOnce).toHaveBeenCalledWith(
      `chat:action:confirm:charged:${ACTION}`,
      expect.objectContaining({ ttlSeconds: expect.any(Number) }),
    );
  });

  it('CONFIRMING preso com post ainda DRAFT: retoma e agenda uma vez', async () => {
    const { service, salesPosts } = setup({
      row: { status: 'CONFIRMING', updatedAt: new Date(Date.now() - 61_000) },
    });
    expect((await service.confirm(USER, ACTION)).status).toBe('CONFIRMED');
    expect(salesPosts.scheduleDraft).toHaveBeenCalledTimes(1);
  });

  it('teto diário: a 21ª confirmação é 429, nada agendado, estorno e volta a PENDING', async () => {
    const { service, salesPosts, counter, table } = setup();
    counter.chargeOnce.mockResolvedValueOnce(CHAT_ACTION_MAX_CONFIRMS_PER_DAY + 1);
    expect(await codeOf(service.confirm(USER, ACTION))).toEqual({
      status: 429,
      code: 'CHAT_ACTION_DAILY_LIMIT',
    });
    expect(salesPosts.scheduleDraft).not.toHaveBeenCalled();
    expect(counter.refundOnce).toHaveBeenCalledTimes(1);
    expect(table.rows[0].status).toBe('PENDING');
  });

  it('Redis fora: 503 (falha fechada), nada agendado, ação segue PENDING', async () => {
    const { service, salesPosts, counter, table } = setup();
    counter.chargeOnce.mockRejectedValueOnce(new StrictCounterUnavailableError());
    expect(await codeOf(service.confirm(USER, ACTION))).toEqual({
      status: 503,
      code: 'CHAT_QUOTA_UNAVAILABLE',
    });
    expect(salesPosts.scheduleDraft).not.toHaveBeenCalled();
    expect(table.rows[0].status).toBe('PENDING');
  });
});

describe('ChatActionsService.confirm obsoleta (QA #886)', () => {
  it.each([
    [
      'horário a menos de 1 min',
      { params: { postId: POST, scheduledAt: new Date(Date.now() + 30_000).toISOString() } },
      undefined,
    ],
    ['post sumiu ou mudou de dono', {}, null],
    ['post deixou de ser DRAFT', {}, post({ status: 'CANCELED' })],
    ['post sem canais', {}, post({ targets: [] })],
  ])('%s: 422 STALE, FAILED com errorCode, nada agendado, replay igual', async (_n, row, p) => {
    const { service, salesPosts, table, counter } = setup({
      row,
      ...(p === undefined ? {} : { post: p as Record<string, unknown> | null }),
    });
    expect(await codeOf(service.confirm(USER, ACTION))).toEqual({
      status: 422,
      code: 'CHAT_ACTION_STALE',
    });
    expect(table.rows[0].status).toBe('FAILED');
    expect(table.rows[0].errorCode).toBeTruthy();
    expect(salesPosts.scheduleDraft).not.toHaveBeenCalled();
    expect(counter.chargeOnce).not.toHaveBeenCalled();
    expect((await codeOf(service.confirm(USER, ACTION))).code).toBe('CHAT_ACTION_STALE');
  });
});

describe('ChatActionsService.confirm: conteúdo mudou desde a proposta (BR-CHAT-016)', () => {
  it('post igual ao da proposta: confirma', async () => {
    const { service, salesPosts } = setup();
    expect((await service.confirm(USER, ACTION)).status).toBe('CONFIRMED');
    expect(salesPosts.scheduleDraft).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['texto editado', { message: 'texto novo que o usuario nunca viu' }],
    ['mídia trocada', { imageUrl: 'https://cdn.example.com/outra.png' }],
    [
      'destino trocado',
      {
        targets: [
          {
            connectionId: 'c2',
            message: null,
            platform: 'TELEGRAM',
            connection: { platform: 'TELEGRAM', label: 'Meu canal' },
          },
        ],
      },
    ],
    [
      'texto final do destino editado',
      {
        targets: [
          {
            connectionId: 'c1',
            message: 'texto novo',
            platform: 'TELEGRAM',
            connection: { platform: 'TELEGRAM', label: 'Meu canal' },
          },
        ],
      },
    ],
  ])('%s: 422 STALE, FAILED, sem scheduleDraft e sem cobrar a cota', async (_name, over) => {
    const { service, salesPosts, posts, table, counter } = setup();
    posts.current = post(over);
    expect(await codeOf(service.confirm(USER, ACTION))).toEqual({
      status: 422,
      code: 'CHAT_ACTION_STALE',
    });
    expect(salesPosts.scheduleDraft).not.toHaveBeenCalled();
    expect(counter.chargeOnce).not.toHaveBeenCalled();
    expect(table.rows[0]).toMatchObject({ status: 'FAILED', errorCode: 'CHAT_ACTION_STALE' });
  });

  it('linha sem impressão guardada: nega por segurança (422 STALE)', async () => {
    const { service, salesPosts } = setup({ row: { result: null } });
    expect((await codeOf(service.confirm(USER, ACTION))).code).toBe('CHAT_ACTION_STALE');
    expect(salesPosts.scheduleDraft).not.toHaveBeenCalled();
  });

  it('a ordem dos destinos não muda a impressão', () => {
    const a = post();
    const t2 = { ...a.targets[0], connectionId: 'c0' };
    const one = { ...a, targets: [...a.targets, t2] };
    const two = { ...a, targets: [t2, ...a.targets] };
    expect(fingerprintOf(one)).toBe(fingerprintOf(two));
  });
});

describe('ChatActionsService.cancel', () => {
  it('cancela PENDING sem tocar no post; repetir é idempotente', async () => {
    const { service, salesPosts, table, prisma } = setup();
    expect((await service.cancel(USER, ACTION)).status).toBe('CANCELED');
    expect((await service.cancel(USER, ACTION)).status).toBe('CANCELED');
    expect(table.rows[0].status).toBe('CANCELED');
    expect(salesPosts.cancelScheduled).not.toHaveBeenCalled();
    expect(salesPosts.scheduleDraft).not.toHaveBeenCalled();
    expect(prisma.auditLog.create).toHaveBeenCalledTimes(1);
  });

  it('ação já CONFIRMED: 409', async () => {
    const { service } = setup({ row: { status: 'CONFIRMED' } });
    expect(await codeOf(service.cancel(USER, ACTION))).toEqual({
      status: 409,
      code: 'CHAT_ACTION_NOT_PENDING',
    });
  });

  it('confirmar depois de cancelar: 409, nada agendado', async () => {
    const { service, salesPosts } = setup();
    await service.cancel(USER, ACTION);
    expect((await codeOf(service.confirm(USER, ACTION))).code).toBe('CHAT_ACTION_NOT_PENDING');
    expect(salesPosts.scheduleDraft).not.toHaveBeenCalled();
  });
});

describe('ChatActionsService.undo (BR-CHAT-017)', () => {
  const confirmed = async () => {
    const ctx = setup();
    await ctx.service.confirm(USER, ACTION);
    return ctx;
  };

  it('antes do despacho: cancelScheduled, UNDONE e undoneAt', async () => {
    const { service, salesPosts, table } = await confirmed();
    const view = await service.undo(USER, ACTION);
    expect(salesPosts.cancelScheduled).toHaveBeenCalledWith(USER, POST);
    expect(view.status).toBe('UNDONE');
    expect(table.rows[0].undoneAt).toBeInstanceOf(Date);
  });

  it('desfazer duas vezes: mesmo corpo, uma chamada ao post', async () => {
    const { service, salesPosts } = await confirmed();
    const first = await service.undo(USER, ACTION);
    expect(await service.undo(USER, ACTION)).toEqual(first);
    expect(salesPosts.cancelScheduled).toHaveBeenCalledTimes(1);
  });

  it.each(['SALES_POST_NOT_CANCELABLE', 'SALES_POST_CANCEL_TOO_LATE'])(
    'depois do despacho (%s): 409 NOT_UNDOABLE e a ação segue CONFIRMED',
    async (code) => {
      const { service, salesPosts, table } = await confirmed();
      salesPosts.cancelScheduled.mockRejectedValueOnce(new ConflictException({ code }));
      expect(await codeOf(service.undo(USER, ACTION))).toEqual({
        status: 409,
        code: 'CHAT_ACTION_NOT_UNDOABLE',
      });
      expect(table.rows[0].status).toBe('CONFIRMED');
    },
  );

  it('faltam menos de 60 s: 409 sem chamar o post', async () => {
    const { service, salesPosts } = setup({
      row: {
        status: 'CONFIRMED',
        params: { postId: POST, scheduledAt: new Date(Date.now() + 30_000).toISOString() },
      },
    });
    expect((await codeOf(service.undo(USER, ACTION))).code).toBe('CHAT_ACTION_NOT_UNDOABLE');
    expect(salesPosts.cancelScheduled).not.toHaveBeenCalled();
  });

  it('ação que não foi confirmada não se desfaz', async () => {
    const { service } = setup();
    expect((await codeOf(service.undo(USER, ACTION))).code).toBe('CHAT_ACTION_NOT_UNDOABLE');
  });
});
