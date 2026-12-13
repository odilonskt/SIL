import { ConflictException, ForbiddenException } from '@nestjs/common';
import { createHash } from 'crypto';
import { DiscordBotService } from './discord-bot.service';
import { DiscordInteraction } from '../interfaces/discord-interaction.interface';

const sha = (v: string) => createHash('sha256').update(v).digest('hex');

// BR-CHAN-019: conexão de canal do Discord pelo bot da plataforma.
describe('DiscordBotService: /conectar (BR-CHAN-019)', () => {
  const OWNER = { id: 'user-1', discord: '555' };
  const CHANNEL = '123456789012345678';
  const MANAGE_GUILD = '32';
  const ADMINISTRATOR = '8';

  let store: Map<string, string>;
  let discordRest: { registerCommands: jest.Mock; canBotAccessChannel: jest.Mock };
  let connections: { connectViaPlatformBot: jest.Mock };
  let prisma: { user: { findUnique: jest.Mock } };
  let service: DiscordBotService;

  const putCode = (code: string, userId = OWNER.id) =>
    store.set(`discord:connect:${sha(code)}`, userId);

  const conectar = (
    over: Partial<DiscordInteraction> & { permissions?: string; code?: string | null } = {},
  ) => {
    const { code = 'abc', ...rest } = over;
    // `in`, não valor padrão: `permissions: undefined` precisa chegar como campo ausente.
    const permissions = 'permissions' in over ? over.permissions : MANAGE_GUILD;
    delete (rest as { permissions?: string }).permissions;
    return service.handleCommand({
      type: 2,
      id: 'i1',
      data: { name: 'conectar', options: code === null ? [] : [{ name: 'codigo', value: code }] },
      member: { user: { id: OWNER.discord }, permissions },
      guild_id: '999999999999999999',
      channel_id: CHANNEL,
      ...rest,
    } as DiscordInteraction);
  };

  beforeEach(() => {
    store = new Map();
    discordRest = {
      registerCommands: jest.fn(),
      canBotAccessChannel: jest.fn().mockResolvedValue(true),
    };
    connections = {
      connectViaPlatformBot: jest.fn().mockResolvedValue({ id: 'c1', alreadyConnected: false }),
    };
    prisma = {
      user: {
        findUnique: jest.fn(async ({ where }: { where: { discordUserId?: string } }) =>
          where.discordUserId === OWNER.discord
            ? { id: OWNER.id, isActive: true, emailVerifiedAt: new Date() }
            : null,
        ),
      },
    };
    const redis = {
      client: {
        get: jest.fn(async (k: string) => store.get(k) ?? null),
        set: jest.fn(async (k: string, v: string) => (store.set(k, v), 'OK')),
        del: jest.fn(async (k: string) => (store.delete(k) ? 1 : 0)),
      },
    };
    service = new DiscordBotService(
      prisma as never,
      {} as never,
      discordRest as never,
      redis as never,
      connections as never,
    );
  });

  it('createConnectCode grava o dono com o hash do código, nunca o código em claro', async () => {
    const code = await service.createConnectCode(OWNER.id);

    expect(code).toMatch(/^[0-9a-f]{32}$/);
    expect(store.get(`discord:connect:${sha(code)}`)).toBe(OWNER.id);
    expect([...store.keys()].join()).not.toContain(code);
  });

  it.each([
    ['MANAGE_GUILD', MANAGE_GUILD],
    ['ADMINISTRATOR', ADMINISTRATOR],
    // 2^40 + 32: bit alto (além de 32 bits) junto com MANAGE_GUILD, o que exige BigInt.
    ['MANAGE_GUILD com bit acima de 32', '1099511627808'],
  ])('quem tem %s conecta o canal com o channelId', async (_n, permissions) => {
    putCode('abc');

    const reply = await conectar({ permissions });

    expect(connections.connectViaPlatformBot).toHaveBeenCalledWith(
      OWNER.id,
      'DISCORD',
      CHANNEL,
      'Discord',
    );
    expect(reply.data.content).toContain('conectado');
    expect(store.size).toBe(0);
  });

  it.each([
    ['sem permissão de gerenciar o servidor', '2048'],
    ['campo ausente', undefined],
    ['campo inválido', 'abc'],
  ])('membro comum (%s) não conecta e o código continua valendo', async (_n, permissions) => {
    putCode('abc');

    const reply = await conectar({ permissions: permissions as string });

    expect(connections.connectViaPlatformBot).not.toHaveBeenCalled();
    expect(reply.data.content).toContain('administra o servidor');
    expect(store.has(`discord:connect:${sha('abc')}`)).toBe(true);
  });

  it('código de outra conta responde como inválido e não consulta o canal', async () => {
    putCode('abc', 'user-2');

    const reply = await conectar();

    expect(reply.data.content).toContain('Código inválido');
    expect(discordRest.canBotAccessChannel).not.toHaveBeenCalled();
    expect(connections.connectViaPlatformBot).not.toHaveBeenCalled();
  });

  it('código inexistente, expirado ou já usado: inválido', async () => {
    const reply = await conectar({ code: 'nada' });

    expect(reply.data.content).toContain('Código inválido');
    expect(connections.connectViaPlatformBot).not.toHaveBeenCalled();
  });

  it('sem código na opção orienta o uso', async () => {
    const reply = await conectar({ code: null });

    expect(reply.data.content).toContain('/conectar codigo:');
  });

  it('autor sem conta vinculada é mandado vincular antes', async () => {
    putCode('abc');
    prisma.user.findUnique.mockResolvedValue(null);

    const reply = await conectar();

    expect(reply.data.content).toContain('/vincular');
    expect(connections.connectViaPlatformBot).not.toHaveBeenCalled();
  });

  it.each([
    ['em DM (sem servidor)', { guild_id: undefined, channel_id: undefined }],
    ['com channel_id que não é snowflake', { channel_id: '../../x' }],
  ])('%s: recusa e não consulta nada', async (_n, over) => {
    putCode('abc');

    const reply = await conectar(over);

    expect(reply.data.content).toContain('dentro de um canal do servidor');
    expect(discordRest.canBotAccessChannel).not.toHaveBeenCalled();
    expect(connections.connectViaPlatformBot).not.toHaveBeenCalled();
  });

  it('bot sem acesso ao canal: avisa, não conecta e o código continua valendo', async () => {
    putCode('abc');
    discordRest.canBotAccessChannel.mockResolvedValue(false);

    const reply = await conectar();

    expect(reply.data.content).toContain('bot do SIL não enxerga');
    expect(connections.connectViaPlatformBot).not.toHaveBeenCalled();
    expect(store.has(`discord:connect:${sha('abc')}`)).toBe(true);
  });

  it('uso único: a segunda tentativa com o mesmo código falha', async () => {
    putCode('abc');

    await conectar();
    const second = await conectar();

    expect(connections.connectViaPlatformBot).toHaveBeenCalledTimes(1);
    expect(second.data.content).toContain('Código inválido');
  });

  it('canal de outra conta: avisa sem dizer de quem', async () => {
    putCode('abc');
    connections.connectViaPlatformBot.mockRejectedValue(new ConflictException('x'));

    const reply = await conectar();

    expect(reply.data.content).toBe('Este canal já está conectado a outra conta.');
  });

  it('limite do plano: repassa a mensagem do plano', async () => {
    putCode('abc');
    connections.connectViaPlatformBot.mockRejectedValue(new ForbiddenException('Limite do plano'));

    const reply = await conectar();

    expect(reply.data.content).toBe('Limite do plano');
  });

  it('canal já conectado à mesma conta responde sem duplicar', async () => {
    putCode('abc');
    connections.connectViaPlatformBot.mockResolvedValue({ id: 'c1', alreadyConnected: true });

    const reply = await conectar();

    expect(reply.data.content).toContain('já está conectado à sua conta');
  });

  describe('verificação do usuário (BR-CHAN-021)', () => {
    it.each([
      ['e-mail não verificado', { role: 'ANALYST', isActive: true, emailVerifiedAt: null }],
      ['conta desativada', { role: 'ANALYST', isActive: false, emailVerifiedAt: new Date() }],
    ])('/logs de staff com %s não lê os logs', async (_n, row) => {
      const findAllLogsForAdmin = jest.fn();
      (service as any).prisma = { user: { findUnique: jest.fn().mockResolvedValue(row) } };
      (service as any).salesPosts = { findAllLogsForAdmin };

      const reply = await service.handleCommand({
        type: 2,
        id: 'i',
        data: { name: 'logs' },
        member: { user: { id: OWNER.discord } },
      } as DiscordInteraction);

      expect(findAllLogsForAdmin).not.toHaveBeenCalled();
      expect(reply.data.content).toContain('Conecte uma conta');
    });

    it.each([
      ['e-mail não verificado', { isActive: true, emailVerifiedAt: null }],
      ['conta desativada', { isActive: false, emailVerifiedAt: new Date() }],
    ])('autor com %s não conecta e o código continua valendo', async (_n, row) => {
      putCode('abc');
      prisma.user.findUnique.mockResolvedValue({ id: OWNER.id, ...row });

      const reply = await conectar();

      expect(reply.data.content).toContain('/vincular');
      expect(connections.connectViaPlatformBot).not.toHaveBeenCalled();
      expect(store.has(`discord:connect:${sha('abc')}`)).toBe(true);
    });

    it.each([
      ['e-mail não verificado', { isActive: true, emailVerifiedAt: null }],
      ['conta desativada', { isActive: false, emailVerifiedAt: new Date() }],
    ])('/vincular com código de conta com %s é recusado e nada é gravado', async (_n, row) => {
      const txSpy = jest.fn();
      (service as any).prisma = {
        discordLinkCode: {
          findUnique: jest.fn().mockResolvedValue({
            id: 'c',
            userId: OWNER.id,
            expiresAt: new Date(Date.now() + 60_000),
            usedAt: null,
          }),
        },
        user: { findUnique: jest.fn().mockResolvedValue(row) },
        $transaction: txSpy,
      };

      const reply = await service.handleCommand({
        type: 2,
        id: 'i',
        data: { name: 'vincular', options: [{ name: 'codigo', value: 'x' }] },
        member: { user: { id: OWNER.discord } },
      } as DiscordInteraction);

      expect(reply.data.content).toContain('não foi verificado');
      expect(txSpy).not.toHaveBeenCalled();
    });
  });
});
