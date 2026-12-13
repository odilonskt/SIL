import { ConflictException, ForbiddenException } from '@nestjs/common';
import { createHash } from 'crypto';
import { TelegramBotService } from './telegram-bot.service';
import { TelegramUpdate } from './interfaces/telegram-update.interface';

const sha = (v: string) => createHash('sha256').update(v).digest('hex');

// BR-CHAN-019: conexão de grupo/canal pelo bot da plataforma.
describe('TelegramBotService: /conectar e revogação (BR-CHAN-019)', () => {
  const OWNER = { id: 'user-1', tg: 111 };
  const GROUP = -1001;

  let store: Map<string, string>;
  let telegram: { sendMessage: jest.Mock; getChatMemberStatus: jest.Mock };
  let connections: { connectViaPlatformBot: jest.Mock; revokePlatformBotChat: jest.Mock };
  let prisma: { user: { findUnique: jest.Mock } };
  let service: TelegramBotService;
  let n: number;

  const redis = () => ({
    get: jest.fn(async (k: string) => store.get(k) ?? null),
    set: jest.fn(async (k: string, v: string) => {
      store.set(k, v);
      return 'OK';
    }),
    del: jest.fn(async (k: string) => (store.delete(k) ? 1 : 0)),
    incr: jest.fn(async (k: string) => {
      const n = Number(store.get(k) ?? 0) + 1;
      store.set(k, String(n));
      return n;
    }),
    expire: jest.fn(async () => 1),
  });

  const putCode = (code: string, userId = OWNER.id) => store.set(`tg:connect:${sha(code)}`, userId);
  const lastReply = () => telegram.sendMessage.mock.calls.at(-1)?.[1] as string | undefined;

  const group = (text: string, from = OWNER.tg, type: 'group' | 'supergroup' = 'supergroup') =>
    service.handleUpdate({
      update_id: ++n,
      message: {
        message_id: n,
        chat: { id: GROUP, type, title: 'Ofertas' },
        from: { id: from },
        text,
      },
    });

  beforeEach(() => {
    n = 0;
    store = new Map();
    telegram = {
      sendMessage: jest.fn().mockResolvedValue(undefined),
      getChatMemberStatus: jest.fn().mockResolvedValue('administrator'),
    };
    connections = {
      connectViaPlatformBot: jest.fn().mockResolvedValue({ id: 'c1', alreadyConnected: false }),
      revokePlatformBotChat: jest.fn().mockResolvedValue(1),
    };
    prisma = {
      user: {
        findUnique: jest.fn(async ({ where }: { where: { telegramChatId?: string } }) =>
          where.telegramChatId === String(OWNER.tg)
            ? { id: OWNER.id, isActive: true, emailVerifiedAt: new Date() }
            : null,
        ),
      },
    };
    service = new TelegramBotService(
      prisma as never,
      telegram as never,
      {} as never,
      {} as never,
      {} as never,
      { hasActiveState: jest.fn() } as never,
      { client: redis() } as never,
      connections as never,
    );
  });

  it('createConnectCode grava o dono com TTL e devolve o código em claro só ao chamador', async () => {
    const code = await service.createConnectCode(OWNER.id);

    expect(code).toMatch(/^[0-9a-f]{32}$/);
    expect(store.get(`tg:connect:${sha(code)}`)).toBe(OWNER.id);
    expect([...store.keys()].join()).not.toContain(code);
  });

  it('admin vinculado conecta o grupo com o chatId e o título', async () => {
    putCode('abc');

    await group('/conectar abc');

    expect(telegram.getChatMemberStatus).toHaveBeenCalledWith(String(GROUP), String(OWNER.tg));
    expect(connections.connectViaPlatformBot).toHaveBeenCalledWith(
      OWNER.id,
      'TELEGRAM',
      String(GROUP),
      'Ofertas',
    );
    expect(lastReply()).toContain('conectado');
    expect(store.size).toBe(0);
  });

  it('aceita o sufixo @bot do comando em grupo', async () => {
    putCode('abc');

    await group('/conectar@sil_bot abc');

    expect(connections.connectViaPlatformBot).toHaveBeenCalledTimes(1);
  });

  it('membro comum não conecta e o código continua valendo para o admin', async () => {
    putCode('abc');
    telegram.getChatMemberStatus.mockResolvedValue('member');

    await group('/conectar abc');

    expect(connections.connectViaPlatformBot).not.toHaveBeenCalled();
    expect(lastReply()).toContain('administradores');
    expect(store.has(`tg:connect:${sha('abc')}`)).toBe(true);
  });

  it('falha ao consultar o Telegram é tratada como não administrador', async () => {
    putCode('abc');
    telegram.getChatMemberStatus.mockResolvedValue(null);

    await group('/conectar abc');

    expect(connections.connectViaPlatformBot).not.toHaveBeenCalled();
  });

  it('código de outra conta responde como inválido e não conecta', async () => {
    putCode('abc', 'user-2');

    await group('/conectar abc');

    expect(connections.connectViaPlatformBot).not.toHaveBeenCalled();
    expect(lastReply()).toBe('Código inválido ou expirado.');
    expect(telegram.getChatMemberStatus).not.toHaveBeenCalled();
  });

  it('remetente sem conta vinculada é mandado vincular antes', async () => {
    putCode('abc');

    await group('/conectar abc', 999);

    expect(connections.connectViaPlatformBot).not.toHaveBeenCalled();
    expect(lastReply()).toContain('/vincular');
  });

  it('código inexistente, expirado ou já usado: inválido, sem conexão', async () => {
    await group('/conectar nada');

    expect(connections.connectViaPlatformBot).not.toHaveBeenCalled();
    expect(lastReply()).toBe('Código inválido ou expirado.');
  });

  it('uso único: a segunda tentativa com o mesmo código falha', async () => {
    putCode('abc');

    await group('/conectar abc');
    await group('/conectar abc');

    expect(connections.connectViaPlatformBot).toHaveBeenCalledTimes(1);
    expect(lastReply()).toBe('Código inválido ou expirado.');
  });

  it('no privado orienta a usar o comando no grupo e não consulta nada', async () => {
    putCode('abc');

    await service.handleUpdate({
      update_id: 1,
      message: {
        message_id: 1,
        chat: { id: OWNER.tg, type: 'private' },
        from: { id: OWNER.tg },
        text: '/conectar abc',
      },
    });

    expect(connections.connectViaPlatformBot).not.toHaveBeenCalled();
    expect(lastReply()).toContain('grupo ou canal');
  });

  it('chat de outra conta: avisa sem dizer de quem', async () => {
    putCode('abc');
    connections.connectViaPlatformBot.mockRejectedValue(
      new ConflictException('Este chat já está conectado a outra conta'),
    );

    await group('/conectar abc');

    expect(lastReply()).toBe('Este chat já está conectado a outra conta.');
  });

  it('limite do plano: repassa a mensagem do plano e nada é criado', async () => {
    putCode('abc');
    connections.connectViaPlatformBot.mockRejectedValue(
      new ForbiddenException('Limite de conexões do plano atingido'),
    );

    await group('/conectar abc');

    expect(lastReply()).toBe('Limite de conexões do plano atingido');
  });

  it('chat já conectado à mesma conta responde sem duplicar', async () => {
    putCode('abc');
    connections.connectViaPlatformBot.mockResolvedValue({ id: 'c1', alreadyConnected: true });

    await group('/conectar abc');

    expect(lastReply()).toContain('já está conectado à sua conta');
  });

  it('canal: a postagem do admin conecta usando só o código (canal não tem remetente)', async () => {
    putCode('abc');

    await service.handleUpdate({
      update_id: 1,
      channel_post: {
        message_id: 1,
        chat: { id: -1002, type: 'channel', title: 'Canal' },
        text: '/conectar abc',
      },
    } as TelegramUpdate);

    expect(telegram.getChatMemberStatus).not.toHaveBeenCalled();
    expect(connections.connectViaPlatformBot).toHaveBeenCalledWith(
      OWNER.id,
      'TELEGRAM',
      '-1002',
      'Canal',
    );
  });

  it('postagem de canal que não é /conectar é ignorada', async () => {
    await service.handleUpdate({
      update_id: 1,
      channel_post: { message_id: 1, chat: { id: -1002, type: 'channel' }, text: 'oferta do dia' },
    } as TelegramUpdate);

    expect(telegram.sendMessage).not.toHaveBeenCalled();
    expect(connections.connectViaPlatformBot).not.toHaveBeenCalled();
  });

  it.each(['left', 'kicked'])('my_chat_member %s pausa as conexões do chat', async (status) => {
    await service.handleUpdate({
      update_id: 1,
      my_chat_member: { chat: { id: GROUP, type: 'supergroup' }, new_chat_member: { status } },
    });

    expect(connections.revokePlatformBotChat).toHaveBeenCalledWith('TELEGRAM', String(GROUP));
  });

  it.each(['member', 'administrator'])('my_chat_member %s não revoga', async (status) => {
    await service.handleUpdate({
      update_id: 1,
      my_chat_member: { chat: { id: GROUP, type: 'supergroup' }, new_chat_member: { status } },
    });

    expect(connections.revokePlatformBotChat).not.toHaveBeenCalled();
  });
});
