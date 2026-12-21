import { PendingActionRefusedError } from '../agent/chat-ports';
import { CHAT_ACTION_MAX_PENDING, CHAT_ACTION_TTL_MS } from '../contract';
import { PrismaPendingActionStore } from './prisma-pending-action.store';
import {
  ACTION,
  fakeActionTable,
  OTHER,
  policyProvider,
  POST,
  USER,
} from './chat-actions.test-utils';

const CONV = '66666666-6666-4666-8666-666666666666';
const HOUR = 3_600_000;

/** Próxima ocorrência de `hourBrt` (horário de Brasília, UTC-3) a pelo menos 2 h à frente. */
function atBrtHour(hourBrt: number): string {
  const d = new Date(Date.now() + 2 * HOUR);
  d.setUTCHours(hourBrt + 3, 0, 0, 0);
  while (d.getTime() < Date.now() + 2 * HOUR) d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString();
}

function setup(post: Record<string, unknown> | null = defaultPost()) {
  const table = fakeActionTable();
  const prisma = {
    salesPost: {
      findFirst: jest.fn(({ where }: { where: { userId: string } }) =>
        Promise.resolve(post && where.userId === USER ? post : null),
      ),
    },
    chatPendingAction: table.delegate,
  };
  const store = new PrismaPendingActionStore(prisma as never, policyProvider as never);
  return { store, prisma, table };
}

const defaultPost = (platform = 'TELEGRAM') => ({
  id: POST,
  message: 'oferta',
  status: 'DRAFT',
  imageUrl: null,
  scheduledAt: null,
  targets: [
    { connectionId: 'c1', message: null, platform, connection: { platform, label: 'Canal' } },
  ],
});

describe('PrismaPendingActionStore (BR-CHAT-016)', () => {
  it('cria só a linha PENDING com TTL de 30 min, sem userId nos params e sem agendar nada', async () => {
    const { store, table, prisma } = setup();
    const at = atBrtHour(12);
    const id = await store.create(
      USER,
      'agendar_post',
      { postId: POST, scheduledAt: at },
      { conversationId: CONV },
    );
    expect(id).toBe(ACTION);
    const row = table.rows[0];
    expect(row).toMatchObject({
      userId: USER,
      conversationId: CONV,
      tool: 'agendar_post',
      status: 'PENDING',
    });
    expect(JSON.stringify(row.params)).not.toMatch(/userId/);
    expect(row.params).toEqual({ postId: POST, scheduledAt: at });
    // Impressão do conteúdo guardada fora de `params`, em hex SHA-256 (nunca o texto do post).
    expect(row.result).toEqual({ contentFingerprint: expect.stringMatching(/^[0-9a-f]{64}$/) });
    expect(JSON.stringify(row.result)).not.toContain('oferta');
    expect((row.expiresAt as Date).getTime() - Date.now()).toBeLessThanOrEqual(CHAT_ACTION_TTL_MS);
    expect((row.expiresAt as Date).getTime() - Date.now()).toBeGreaterThan(
      CHAT_ACTION_TTL_MS - 5000,
    );
    expect(prisma.salesPost.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: POST, userId: USER, status: 'DRAFT' } }),
    );
  });

  it('rascunho sem canal de destino: recusa (o usuário escolhe os canais antes) e nada é criado', async () => {
    const { store, table } = setup({ ...defaultPost(), targets: [] });
    await expect(
      store.create(USER, 'agendar_post', { postId: POST, scheduledAt: atBrtHour(12) }),
    ).rejects.toBeInstanceOf(PendingActionRefusedError);
    expect(table.rows).toHaveLength(0);
  });

  it('post de outro usuário ou inexistente: recusa genérica e nada é criado', async () => {
    const { store, table } = setup();
    await expect(
      store.create(OTHER, 'agendar_post', { postId: POST, scheduledAt: atBrtHour(12) }),
    ).rejects.toBeInstanceOf(PendingActionRefusedError);
    const none = setup(null);
    await expect(
      none.store.create(USER, 'agendar_post', { postId: POST, scheduledAt: atBrtHour(12) }),
    ).rejects.toThrow(/Rascunho não encontrado/);
    expect(table.rows).toHaveLength(0);
    expect(none.table.rows).toHaveLength(0);
  });

  it('horário no passado ou além de 30 dias: recusa com o intervalo aceito', async () => {
    const { store, table } = setup();
    for (const scheduledAt of [
      new Date(Date.now() - HOUR).toISOString(),
      new Date(Date.now() + 31 * 24 * HOUR).toISOString(),
    ]) {
      await expect(
        store.create(USER, 'agendar_post', { postId: POST, scheduledAt }),
      ).rejects.toThrow(/entre 1 minuto e 30 dias/);
    }
    expect(table.rows).toHaveLength(0);
  });

  it('params com userId ou campo extra são recusados (strict)', async () => {
    const { store, table } = setup();
    await expect(
      store.create(USER, 'agendar_post', {
        postId: POST,
        scheduledAt: atBrtHour(12),
        userId: OTHER,
      }),
    ).rejects.toBeInstanceOf(PendingActionRefusedError);
    expect(table.rows).toHaveLength(0);
  });

  it('teto de 5 pendentes não expiradas', async () => {
    const { store, table } = setup();
    for (let i = 0; i < CHAT_ACTION_MAX_PENDING; i++) {
      table.rows.push({
        id: `a${i}`,
        userId: USER,
        status: 'PENDING',
        expiresAt: new Date(Date.now() + HOUR),
      });
    }
    await expect(
      store.create(USER, 'agendar_post', { postId: POST, scheduledAt: atBrtHour(12) }),
    ).rejects.toThrow(/aguardando confirmação demais/);
    expect(table.delegate.create).not.toHaveBeenCalled();
  });

  it('pendentes expiradas não contam no teto', async () => {
    const { store, table } = setup();
    for (let i = 0; i < 5; i++) {
      table.rows.push({
        id: `a${i}`,
        userId: USER,
        status: 'PENDING',
        expiresAt: new Date(Date.now() - 1000),
      });
    }
    await expect(
      store.create(USER, 'agendar_post', { postId: POST, scheduledAt: atBrtHour(12) }),
    ).resolves.toBe(ACTION);
  });

  it('janela de silêncio do WhatsApp em grupos (Z-API): recusa; Telegram na mesma hora passa', async () => {
    const zapi = setup(defaultPost('WHATSAPP_ZAPI'));
    await expect(
      zapi.store.create(USER, 'agendar_post', { postId: POST, scheduledAt: atBrtHour(23) }),
    ).rejects.toThrow(/silêncio/);
    expect(zapi.table.rows).toHaveLength(0);
    await expect(
      zapi.store.create(USER, 'agendar_post', { postId: POST, scheduledAt: atBrtHour(12) }),
    ).resolves.toBe(ACTION);
    const tg = setup(defaultPost('TELEGRAM'));
    await expect(
      tg.store.create(USER, 'agendar_post', { postId: POST, scheduledAt: atBrtHour(23) }),
    ).resolves.toBe(ACTION);
  });

  it('ferramenta que não é agendar_post não cria linha', async () => {
    const { store, table } = setup();
    await expect(store.create(USER, 'gerar_anuncio', { productId: POST })).rejects.toBeInstanceOf(
      PendingActionRefusedError,
    );
    expect(table.rows).toHaveLength(0);
  });
});
