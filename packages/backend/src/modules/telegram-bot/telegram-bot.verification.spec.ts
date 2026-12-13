import { createHash } from 'crypto';
import { TelegramBotService } from './telegram-bot.service';
import { TelegramUpdate } from './interfaces/telegram-update.interface';

const sha = (v: string) => createHash('sha256').update(v).digest('hex');

// BR-CHAN-021: o bot só age para usuário cadastrado, ativo e com e-mail verificado.
describe('TelegramBotService: verificação do usuário (BR-CHAN-021)', () => {
  const TG = 111;
  let store: Map<string, string>;
  let telegram: { sendMessage: jest.Mock };
  let mail: { sendTelegramLinkCodeEmail: jest.Mock };
  let users: Record<string, any>;
  let linkCodes: any[];
  let prisma: any;
  let service: TelegramBotService;
  let n: number;

  const send = (text: string, type: 'private' | 'supergroup' = 'private', from = TG) =>
    service.handleUpdate({
      update_id: ++n,
      message: {
        message_id: n,
        chat: { id: type === 'private' ? from : -1001, type },
        from: { id: from },
        text,
      },
    } as TelegramUpdate);

  beforeEach(() => {
    n = 0;
    store = new Map();
    telegram = { sendMessage: jest.fn().mockResolvedValue(undefined) };
    mail = { sendTelegramLinkCodeEmail: jest.fn().mockResolvedValue(undefined) };
    users = {};
    linkCodes = [];
    prisma = {
      user: {
        findUnique: jest.fn(async ({ where }: any) => {
          const all = Object.values(users);
          if (where.email) return users[where.email] ?? null;
          if (where.telegramChatId)
            return all.find((u: any) => u.telegramChatId === where.telegramChatId) ?? null;
          return all.find((u: any) => u.id === where.id) ?? null;
        }),
        update: jest.fn().mockResolvedValue({}),
      },
      telegramLinkCode: {
        findFirst: jest.fn(
          async ({ where }: any) => linkCodes.find((c) => c.codeHash === where.codeHash) ?? null,
        ),
        update: jest.fn().mockResolvedValue({}),
        create: jest.fn(async ({ data }: any) =>
          linkCodes.push({ id: 'lc', usedAt: null, ...data }),
        ),
        deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
      auditLog: { create: jest.fn().mockResolvedValue({}) },
      $transaction: jest.fn((ops: unknown[]) => Promise.all(ops)),
    };
    const redis = {
      client: {
        get: jest.fn(async (k: string) => store.get(k) ?? null),
        set: jest.fn(async (k: string, v: string) => (store.set(k, v), 'OK')),
        del: jest.fn(async (k: string) => (store.delete(k) ? 1 : 0)),
        incr: jest.fn(async (k: string) => {
          const c = Number(store.get(k) ?? 0) + 1;
          store.set(k, String(c));
          return c;
        }),
        expire: jest.fn(async () => 1),
      },
    };
    service = new TelegramBotService(
      prisma,
      telegram as never,
      mail as never,
      { create: jest.fn().mockResolvedValue({ shortUrl: 'https://s/x' }) } as never,
      { getAffiliateLinkAnalytics: jest.fn() } as never,
      { hasActiveState: jest.fn(), startDivulgar: jest.fn() } as never,
      redis as never,
      {} as never,
      { get: jest.fn().mockReturnValue('https://app.sil.test/') } as never,
    );
  });

  const addUser = (extra: Record<string, unknown> = {}) =>
    (users['a@b.com'] = {
      id: 'u1',
      email: 'a@b.com',
      isActive: true,
      telegramChatId: String(TG),
      emailVerifiedAt: new Date(),
      ...extra,
    });

  describe('/vincular', () => {
    it('e-mail verificado recebe o código', async () => {
      addUser({ telegramChatId: null });

      await send('/vincular a@b.com');

      expect(mail.sendTelegramLinkCodeEmail).toHaveBeenCalledTimes(1);
    });

    it('e-mail não verificado não recebe código e a resposta é a mesma de e-mail inexistente', async () => {
      addUser({ telegramChatId: null, emailVerifiedAt: null });
      await send('/vincular a@b.com');
      const unverified = telegram.sendMessage.mock.calls[0][1];

      await send('/vincular ninguem@x.com');

      expect(mail.sendTelegramLinkCodeEmail).not.toHaveBeenCalled();
      expect(telegram.sendMessage.mock.calls[1][1]).toBe(unverified);
      expect(unverified).toContain('verificado');
    });

    it('conta desativada não recebe código', async () => {
      addUser({ telegramChatId: null, isActive: false });

      await send('/vincular a@b.com');

      expect(mail.sendTelegramLinkCodeEmail).not.toHaveBeenCalled();
    });
  });

  describe('confirmação de código', () => {
    const putCode = (code: string, userId = 'u1') =>
      linkCodes.push({
        id: 'lc1',
        userId,
        codeHash: sha(code),
        telegramId: null,
        expiresAt: new Date(Date.now() + 60_000),
        usedAt: null,
      });

    it('código de conta sem e-mail verificado não vincula', async () => {
      addUser({ telegramChatId: null, emailVerifiedAt: null });
      putCode('ABC12345');

      await send('/confirmar ABC12345');

      expect(prisma.$transaction).not.toHaveBeenCalled();
      expect(telegram.sendMessage.mock.calls[0][1]).toContain('não foi verificado');
    });

    it('código de conta desativada não vincula', async () => {
      addUser({ telegramChatId: null, isActive: false });
      putCode('ABC12345');

      await send('/confirmar ABC12345');

      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('conta verificada vincula', async () => {
      addUser({ telegramChatId: null });
      putCode('ABC12345');

      await send('/confirmar ABC12345');

      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    });
  });

  describe('comandos que agem pela conta', () => {
    it.each(['/stats', '/divulgar', '/montarproduto', '/gerarlink AMAZON https://amazon.com.br/x'])(
      '%s de quem não tem conta vinculada só recebe o caminho de cadastro',
      async (cmd) => {
        await send(cmd);

        expect(telegram.sendMessage).toHaveBeenCalledTimes(1);
        const body = telegram.sendMessage.mock.calls[0][1] as string;
        expect(body).toContain('https://app.sil.test/register');
        expect(body).toContain('/vincular');
      },
    );

    it('vinculado mas com e-mail não verificado é tratado como sem cadastro', async () => {
      addUser({ emailVerifiedAt: null });

      await send('/stats');

      expect(telegram.sendMessage.mock.calls[0][1]).toContain('Crie sua conta');
    });

    it('conta desativada é tratada como sem cadastro', async () => {
      addUser({ isActive: false });

      await send('/stats');

      expect(telegram.sendMessage.mock.calls[0][1]).toContain('Crie sua conta');
    });

    it('a resposta ao desconhecido é igual para qualquer pessoa e não cita dados de ninguém', async () => {
      addUser({ telegramChatId: '999', name: 'Maria', plan: 'PRO' });

      await send('/stats', 'private', 222);
      await send('/stats', 'private', 333);

      const [a, b] = telegram.sendMessage.mock.calls.map((c) => c[1] as string);
      expect(a).toBe(b);
      expect(a).not.toMatch(/Maria|a@b\.com|PRO/);
    });

    it('passado o teto por identificador o bot fica em silêncio', async () => {
      for (let i = 0; i < 15; i++) await send('/stats');

      expect(telegram.sendMessage).toHaveBeenCalledTimes(10);
    });

    it('Redis fora: não responde (falha fechada) e não executa nada', async () => {
      (service as any).redis.client.incr = jest.fn().mockRejectedValue(new Error('redis fora'));

      await send('/stats');

      expect(telegram.sendMessage).not.toHaveBeenCalled();
    });
  });

  describe('em grupo', () => {
    it('URL de marketplace de quem não está vinculado é ignorada em silêncio', async () => {
      await send('https://www.amazon.com.br/dp/B0', 'supergroup', 777);

      expect(telegram.sendMessage).not.toHaveBeenCalled();
    });

    it('URL de marketplace de conta sem e-mail verificado é ignorada em silêncio', async () => {
      addUser({ emailVerifiedAt: null });

      await send('https://www.amazon.com.br/dp/B0', 'supergroup');

      expect(telegram.sendMessage).not.toHaveBeenCalled();
    });

    it('/start com código em grupo é ignorado: o código não pode ser confirmado à vista de todos', async () => {
      addUser({ telegramChatId: null });
      linkCodes.push({
        id: 'lc',
        userId: 'u1',
        codeHash: sha('ABC12345'),
        telegramId: null,
        expiresAt: new Date(Date.now() + 60_000),
        usedAt: null,
      });

      await send('/start ABC12345', 'supergroup');

      expect(prisma.$transaction).not.toHaveBeenCalled();
      expect(telegram.sendMessage).not.toHaveBeenCalled();
    });

    it('bot adicionado ao grupo (member) não ativa nada nem responde', async () => {
      await service.handleUpdate({
        update_id: 1,
        my_chat_member: {
          chat: { id: -1001, type: 'supergroup' },
          new_chat_member: { status: 'member' },
        },
      });

      expect(telegram.sendMessage).not.toHaveBeenCalled();
    });
  });

  describe('/conectar: teto das recusas', () => {
    it('membro que insiste em /conectar com código errado deixa de receber resposta depois do teto', async () => {
      for (let i = 0; i < 15; i++) await send('/conectar errado', 'supergroup', 777);

      expect(telegram.sendMessage).toHaveBeenCalledTimes(10);
    });

    it('Redis fora: recusa em silêncio e não conecta', async () => {
      (service as any).redis.client.incr = jest.fn().mockRejectedValue(new Error('redis fora'));

      await send('/conectar errado', 'supergroup', 777);

      expect(telegram.sendMessage).not.toHaveBeenCalled();
    });
  });
});
