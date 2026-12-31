import { createHash } from 'crypto';
import { TelegramBotService } from './telegram-bot.service';
import { TelegramUpdate } from './interfaces/telegram-update.interface';

const sha = (v: string) => createHash('sha256').update(v).digest('hex');

// Redis falso em memória: só o que o serviço usa. TTL é ignorado; `fail` simula Redis fora.
class FakeRedis {
  store = new Map<string, string>();
  fail = false;
  private guard() {
    if (this.fail) throw new Error('redis fora');
  }
  async get(k: string) {
    this.guard();
    return this.store.get(k) ?? null;
  }
  async set(k: string, v: string, ...args: unknown[]) {
    this.guard();
    if (args.includes('NX') && this.store.has(k)) return null;
    this.store.set(k, v);
    return 'OK';
  }
  async incr(k: string) {
    this.guard();
    const n = Number(this.store.get(k) ?? 0) + 1;
    this.store.set(k, String(n));
    return n;
  }
  async expire() {
    this.guard();
    return 1;
  }
  async del(k: string) {
    this.guard();
    return this.store.delete(k) ? 1 : 0;
  }
}

interface Row {
  id: string;
  userId: string;
  codeHash: string;
  telegramId: string | null;
  expiresAt: Date;
  usedAt: Date | null;
}
interface TestUser {
  id: string;
  email: string;
  isActive: boolean;
  telegramChatId: string | null;
}

describe('TelegramBotService', () => {
  const LOCK_MSG = 'Muitas tentativas';
  const DOWN_MSG = 'indisponível';
  const INVALID = 'Código inválido ou expirado.';

  let redis: FakeRedis;
  let rows: Row[];
  let users: Record<string, TestUser>;
  let prisma: any;
  let telegram: { sendMessage: jest.Mock };
  let mail: { sendTelegramLinkCodeEmail: jest.Mock };
  let affiliateLinks: { create: jest.Mock };
  let service: TelegramBotService;
  let updateId: number;
  let nextRow: number;

  const user = (id: string, email: string, extra: Partial<TestUser> = {}) =>
    (users[email] = { id, email, isActive: true, telegramChatId: null, ...extra });

  function build() {
    service = new TelegramBotService(
      prisma,
      telegram as never,
      mail as never,
      affiliateLinks as never,
      {} as never,
      { hasActiveState: jest.fn() } as never,
      { client: redis } as never,
      {} as never,
    );
  }

  beforeEach(() => {
    redis = new FakeRedis();
    rows = [];
    users = {};
    updateId = 0;
    nextRow = 0;
    const matches = (r: Row, w: any): boolean =>
      (w.codeHash === undefined || r.codeHash === w.codeHash) &&
      (w.userId === undefined || r.userId === w.userId) &&
      (w.telegramId === undefined || r.telegramId === w.telegramId) &&
      (w.OR === undefined || w.OR.some((o: any) => matches(r, o)));
    prisma = {
      user: {
        findUnique: jest.fn(async ({ where }: any) => {
          const all = Object.values(users);
          if (where.email) return users[where.email] ?? null;
          if (where.telegramChatId)
            return (
              all.find(
                (u) =>
                  u.telegramChatId === where.telegramChatId &&
                  (where.isActive === undefined || (u.isActive ?? true) === where.isActive),
              ) ?? null
            );
          return all.find((u) => u.id === where.id) ?? null;
        }),
        update: jest.fn(async ({ where, data }: any) => {
          const u = Object.values(users).find((x) => x.id === where.id)!;
          Object.assign(u, data);
          return u;
        }),
      },
      telegramLinkCode: {
        // findUnique existe só para a fase vermelha: o código antigo o usa.
        findUnique: jest.fn(async ({ where }: any) => rows.find((r) => matches(r, where)) ?? null),
        findFirst: jest.fn(async ({ where }: any) => rows.find((r) => matches(r, where)) ?? null),
        deleteMany: jest.fn(async ({ where }: any) => {
          rows = rows.filter((r) => !matches(r, where));
        }),
        create: jest.fn(async ({ data }: any) => {
          rows.push({ id: `r${nextRow++}`, usedAt: null, telegramId: null, ...data });
        }),
        update: jest.fn(async ({ where, data }: any) => {
          Object.assign(
            rows.find((r) => r.id === where.id),
            data,
          );
        }),
      },
      auditLog: { create: jest.fn(async () => undefined) },
      $transaction: jest.fn(async (ops: unknown[]) => Promise.all(ops)),
    };
    telegram = { sendMessage: jest.fn().mockResolvedValue(undefined) };
    mail = { sendTelegramLinkCodeEmail: jest.fn().mockResolvedValue(undefined) };
    affiliateLinks = { create: jest.fn().mockResolvedValue({ shortUrl: 'https://s/x' }) };
    build();
  });

  const send = (from: number, text: string, id = ++updateId) =>
    service.handleUpdate({
      update_id: id,
      message: { message_id: 1, chat: { id: from, type: 'private' }, from: { id: from }, text },
    } as TelegramUpdate);
  const lastReply = () => telegram.sendMessage.mock.calls.at(-1)![1] as string;
  const lastCode = () => mail.sendTelegramLinkCodeEmail.mock.calls.at(-1)![1] as string;

  async function panelCode(userId: string, code = 'a'.repeat(32)) {
    rows.push({
      id: `p${nextRow++}`,
      userId,
      codeHash: sha(code),
      telegramId: null,
      expiresAt: new Date(Date.now() + 60_000),
      usedAt: null,
    });
    return code;
  }

  describe('vínculo preso ao solicitante', () => {
    it('outro telegramId não confirma o código e o erro conta', async () => {
      user('u1', 'v@x.com');
      await send(111, '/vincular v@x.com');
      const code = lastCode();

      await send(222, `/confirmar ${code}`);

      expect(lastReply()).toBe(INVALID);
      expect(users['v@x.com'].telegramChatId).toBeNull();
      expect(rows[0].usedAt).toBeNull();
      expect(redis.store.get('tg:attempts:222')).toBe('1');
    });

    it('o solicitante confirma', async () => {
      user('u1', 'v@x.com');
      await send(111, '/vincular v@x.com');
      await send(111, `/confirmar ${lastCode()}`);

      expect(users['v@x.com'].telegramChatId).toBe('111');
      expect(rows[0].usedAt).not.toBeNull();
      expect(prisma.auditLog.create).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ action: 'TELEGRAM_LINKED' }) }),
      );
      expect(lastReply()).toContain('Conta conectada');
    });

    it('código do painel vale para qualquer telegramId, uma vez só', async () => {
      user('u1', 'v@x.com');
      const code = await panelCode('u1');

      await send(333, `/start ${code}`);
      expect(users['v@x.com'].telegramChatId).toBe('333');

      await send(444, `/start ${code}`);
      expect(lastReply()).toBe(INVALID);
    });

    it('código expirado é recusado', async () => {
      user('u1', 'v@x.com');
      await send(111, '/vincular v@x.com');
      rows[0].expiresAt = new Date(Date.now() - 1000);
      await send(111, `/confirmar ${lastCode()}`);

      expect(lastReply()).toBe(INVALID);
      expect(users['v@x.com'].telegramChatId).toBeNull();
    });

    it('telegramId já vinculado a outra conta pede /desvincular', async () => {
      user('x', 'x@x.com', { telegramChatId: '111' });
      user('y', 'y@x.com');
      const code = await panelCode('y');

      await send(111, `/confirmar ${code}`);

      expect(lastReply()).toContain('/desvincular');
      expect(users['y@x.com'].telegramChatId).toBeNull();
    });
  });

  describe('código forte e um pendente por telegramId', () => {
    it('8 caracteres do alfabeto, só o hash é gravado', async () => {
      user('u1', 'v@x.com');
      await send(111, '/vincular v@x.com');

      expect(lastCode()).toMatch(/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{8}$/);
      expect(rows).toHaveLength(1);
      expect(rows[0].codeHash).toBe(sha(lastCode()));
      expect(rows[0].telegramId).toBe('111');
      expect(JSON.stringify(rows[0])).not.toContain(lastCode());
    });

    it('e-mail com outra caixa encontra a conta (#76)', async () => {
      user('u1', 'v@x.com');
      await send(111, '/vincular V@X.com');

      expect(mail.sendTelegramLinkCodeEmail).toHaveBeenCalledWith('v@x.com', expect.any(String));
    });

    it('segundo pedido do mesmo telegramId invalida o anterior', async () => {
      user('u1', 'a@x.com');
      user('u2', 'b@x.com');
      await send(111, '/vincular a@x.com');
      const codeA = lastCode();
      await send(111, '/vincular b@x.com');

      expect(rows).toHaveLength(1);
      await send(111, `/confirmar ${codeA}`);
      expect(lastReply()).toBe(INVALID);
    });

    it('10 e-mails: no máximo 1 pendente e só 3 e-mails enviados', async () => {
      for (let i = 0; i < 10; i++) user(`u${i}`, `e${i}@x.com`);
      for (let i = 0; i < 10; i++) await send(111, `/vincular e${i}@x.com`);

      expect(rows.filter((r) => r.telegramId === '111')).toHaveLength(1);
      expect(mail.sendTelegramLinkCodeEmail).toHaveBeenCalledTimes(3);
    });
  });

  describe('tentativas limitadas', () => {
    it('5 erros travam; a 6ª, mesmo certa, não consulta o banco', async () => {
      user('u1', 'v@x.com');
      const code = await panelCode('u1');
      for (let i = 0; i < 5; i++) await send(222, '/confirmar ZZZZZZZZ');
      const before =
        prisma.telegramLinkCode.findFirst.mock.calls.length +
        prisma.telegramLinkCode.findUnique.mock.calls.length;

      await send(222, `/confirmar ${code}`);

      expect(lastReply()).toContain(LOCK_MSG);
      expect(
        prisma.telegramLinkCode.findFirst.mock.calls.length +
          prisma.telegramLinkCode.findUnique.mock.calls.length,
      ).toBe(before);
      expect(users['v@x.com'].telegramChatId).toBeNull();
    });

    it('bloqueio expirado libera', async () => {
      user('u1', 'v@x.com');
      const code = await panelCode('u1');
      for (let i = 0; i < 5; i++) await send(222, '/confirmar ZZZZZZZZ');
      redis.store.delete('tg:lock:222');
      redis.store.delete('tg:attempts:222');

      await send(222, `/confirmar ${code}`);
      expect(users['v@x.com'].telegramChatId).toBe('222');
    });

    it('acerto zera o contador', async () => {
      user('u1', 'v@x.com');
      for (let i = 0; i < 3; i++) await send(111, '/confirmar ZZZZZZZZ');
      expect(redis.store.get('tg:attempts:111')).toBe('3');
      await send(111, `/confirmar ${await panelCode('u1')}`);

      expect(users['v@x.com'].telegramChatId).toBe('111');
      expect(redis.store.has('tg:attempts:111')).toBe(false);
    });

    it('/start com chute também conta', async () => {
      await send(222, '/start chute');
      expect(redis.store.get('tg:attempts:222')).toBe('1');
    });

    it('Redis fora nega /confirmar e /vincular', async () => {
      user('u1', 'v@x.com');
      const code = await panelCode('u1');
      redis.fail = true;

      await send(111, `/confirmar ${code}`);
      expect(lastReply()).toContain(DOWN_MSG);
      expect(users['v@x.com'].telegramChatId).toBeNull();

      const rowsBefore = rows.length;
      await send(111, '/vincular v@x.com');
      expect(lastReply()).toContain(DOWN_MSG);
      expect(mail.sendTelegramLinkCodeEmail).not.toHaveBeenCalled();
      expect(rows).toHaveLength(rowsBefore);
    });
  });

  describe('pedidos de /vincular limitados', () => {
    it('3 por telegramId, resposta do 4º idêntica', async () => {
      for (let i = 0; i < 4; i++) user(`u${i}`, `e${i}@x.com`);
      const replies: string[] = [];
      for (let i = 0; i < 4; i++) {
        await send(111, `/vincular e${i}@x.com`);
        replies.push(lastReply());
      }
      expect(mail.sendTelegramLinkCodeEmail).toHaveBeenCalledTimes(3);
      expect(new Set(replies).size).toBe(1);
    });

    it('3 por e-mail (mail-bomb)', async () => {
      user('u1', 'v@x.com');
      const replies: string[] = [];
      for (const tid of [1, 2, 3, 4]) {
        await send(tid, '/vincular v@x.com');
        replies.push(lastReply());
      }
      expect(mail.sendTelegramLinkCodeEmail).toHaveBeenCalledTimes(3);
      expect(new Set(replies).size).toBe(1);
    });

    it('e-mail inexistente, inativo e existente: mesma resposta, sem 123456', async () => {
      user('u1', 'ok@x.com');
      user('u2', 'off@x.com', { isActive: false });
      const replies: string[] = [];
      for (const e of ['nope@x.com', 'off@x.com', 'ok@x.com']) {
        await send(111, `/vincular ${e}`);
        replies.push(lastReply());
      }
      expect(new Set(replies).size).toBe(1);
      expect(replies[0]).not.toContain('123456');
      expect(redis.store.get('tg:vincular:tid:111')).toBe('3');
    });

    it('e-mail nunca aparece em chave Redis nem em log', async () => {
      user('u1', 'Victim@x.com');
      const logs = jest.spyOn((service as any).logger, 'error').mockImplementation(() => undefined);
      const warn = jest.spyOn((service as any).logger, 'warn').mockImplementation(() => undefined);
      await send(111, '/vincular Victim@x.com');

      expect([...redis.store.keys()].join(' ').toLowerCase()).not.toContain('victim');
      expect(redis.store.has(`tg:vincular:email:${sha('victim@x.com')}`)).toBe(true);
      expect(JSON.stringify([...logs.mock.calls, ...warn.mock.calls])).not.toContain('ictim');
    });
  });

  describe('/stats e /divulgar só no chat privado', () => {
    const GROUP_ID = -1001234567890;
    const PRIVATE_MSG = 'só funciona no chat privado';
    let analytics: { getAffiliateLinkAnalytics: jest.Mock };
    let wizard: { hasActiveState: jest.Mock; startDivulgar: jest.Mock; startColarLink: jest.Mock };

    beforeEach(() => {
      user('u1', 'v@x.com', { telegramChatId: '111' });
      analytics = {
        getAffiliateLinkAnalytics: jest.fn().mockResolvedValue({
          totalLinks: 7,
          totalClicks: 42,
          links: [{ marketplace: 'AMAZON', clicks: 30 }],
        }),
      };
      wizard = { hasActiveState: jest.fn(), startDivulgar: jest.fn(), startColarLink: jest.fn() };
      service = new TelegramBotService(
        prisma,
        telegram as never,
        mail as never,
        affiliateLinks as never,
        analytics as never,
        wizard as never,
        { client: redis } as never,
        {} as never,
      );
    });

    const inGroup = (type: 'group' | 'supergroup', from: number, text: string) =>
      service.handleUpdate({
        update_id: ++updateId,
        message: { message_id: 55, chat: { id: GROUP_ID, type }, from: { id: from }, text },
      } as TelegramUpdate);

    describe('link colado no privado', () => {
      const inPrivate = (text: string) =>
        service.handleUpdate({
          update_id: ++updateId,
          message: { message_id: 56, chat: { id: 111, type: 'private' }, from: { id: 111 }, text },
        } as TelegramUpdate);

      it('conta vinculada e sem conversa: abre a divulgação com a URL', async () => {
        wizard.hasActiveState.mockResolvedValue(false);

        await inPrivate('olha isso https://www.amazon.com.br/dp/B0TEST');

        expect(wizard.startColarLink).toHaveBeenCalledWith(
          'u1',
          '111',
          'https://www.amazon.com.br/dp/B0TEST',
        );
      });

      it('conversa em andamento: o texto vai para o assistente, não abre outra divulgação', async () => {
        wizard.hasActiveState.mockResolvedValue(true);
        (wizard as { handleFreeText?: jest.Mock }).handleFreeText = jest.fn();

        await inPrivate('https://www.amazon.com.br/dp/B0TEST');

        expect(wizard.startColarLink).not.toHaveBeenCalled();
      });

      it('texto sem URL não faz nada', async () => {
        wizard.hasActiveState.mockResolvedValue(false);

        await inPrivate('oi');

        expect(wizard.startColarLink).not.toHaveBeenCalled();
      });
    });

    describe.each(['group', 'supergroup'] as const)('em %s', (type) => {
      it.each(['/stats', '/divulgar', '/stats@SilBot', '/divulgar@SilBot extra'])(
        '%s de conta vinculada: só avisa (em reply), sem dados e sem abrir o assistente',
        async (text) => {
          await inGroup(type, 111, text);

          expect(analytics.getAffiliateLinkAnalytics).not.toHaveBeenCalled();
          expect(wizard.startDivulgar).not.toHaveBeenCalled();
          expect(telegram.sendMessage).toHaveBeenCalledTimes(1);
          const [chat, body, opts] = telegram.sendMessage.mock.calls[0];
          expect(chat).toBe(String(GROUP_ID));
          expect(body).toContain(PRIVATE_MSG);
          // cita o comando que a pessoa digitou (sem o @bot e sem argumentos), para ela repetir no privado
          expect(body).toContain(`envie ${text.split(/\s/)[0].split('@')[0]} lá`);
          expect(body).not.toContain('42');
          expect(opts).toEqual({ replyToMessageId: 55 });
        },
      );

      it('quem não tem conta recebe a MESMA resposta para o mesmo comando, sem consultar a conta (não revela vínculo)', async () => {
        await inGroup(type, 999, '/stats');
        const strangerReply = telegram.sendMessage.mock.calls[0][1];

        telegram.sendMessage.mockClear();
        await inGroup(type, 111, '/stats');

        expect(strangerReply).toBe(telegram.sendMessage.mock.calls[0][1]);
        expect(strangerReply).not.toContain('/vincular');
        expect(prisma.user.findUnique).not.toHaveBeenCalled();
      });
    });

    it('o que já funcionava em grupo segue igual: URL de marketplace de conta vinculada gera o link', async () => {
      await inGroup('group', 111, 'olha https://www.amazon.com.br/dp/B0TEST123');

      expect(affiliateLinks.create).toHaveBeenCalledWith('u1', {
        marketplace: 'AMAZON',
        productUrl: 'https://www.amazon.com.br/dp/B0TEST123',
      });
      expect(telegram.sendMessage).toHaveBeenCalledWith(
        String(GROUP_ID),
        expect.stringContaining('https://s/x'),
        { replyToMessageId: 55 },
      );
    });

    it('conta desativada não gera link no grupo nem vê números no privado (BR-USER-004)', async () => {
      user('u1', 'v@x.com', { telegramChatId: '111', isActive: false });

      await inGroup('group', 111, 'olha https://www.amazon.com.br/dp/B0TEST123');
      await send(111, '/stats');

      expect(affiliateLinks.create).not.toHaveBeenCalled();
      expect(analytics.getAffiliateLinkAnalytics).not.toHaveBeenCalled();
      expect(lastReply()).toContain('/vincular');
    });

    it('comando desconhecido em grupo continua em silêncio', async () => {
      await inGroup('group', 111, '/qualquercoisa');
      expect(telegram.sendMessage).not.toHaveBeenCalled();
    });

    it('no chat privado /stats mostra os números da conta', async () => {
      await send(111, '/stats');

      expect(analytics.getAffiliateLinkAnalytics).toHaveBeenCalledWith('u1');
      expect(lastReply()).toContain('Cliques totais: 42');
      expect(lastReply()).not.toContain(PRIVATE_MSG);
    });

    it('no chat privado /divulgar abre o assistente com o chat da pessoa', async () => {
      await send(111, '/divulgar');

      expect(wizard.startDivulgar).toHaveBeenCalledWith('u1', '111');
      expect(telegram.sendMessage).not.toHaveBeenCalled();
    });
  });
});
