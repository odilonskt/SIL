import { ForbiddenException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DiscordBotService } from './discord-bot.service';
import { SalesPostsService } from '../../automation/sales-posts.service';
import { SocialConnectionsService } from '../../automation/social-connections.service';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { RedisService } from '../../shared/redis/redis.service';
import { DiscordRestClient } from '../infrastructure/discord-rest.client';
import { DiscordInteractionType } from '../interfaces/discord-interaction.interface';

interface PrismaMock {
  discordLinkCode: {
    deleteMany: jest.Mock;
    create: jest.Mock;
    findUnique: jest.Mock;
    update: jest.Mock;
  };
  user: { findUnique: jest.Mock; updateMany: jest.Mock; update: jest.Mock };
  auditLog: { create: jest.Mock };
  $transaction: jest.Mock;
}

describe('DiscordBotService', () => {
  let service: DiscordBotService;
  let prisma: PrismaMock;
  let salesPosts: { findAllLogsForAdmin: jest.Mock };
  let discordRest: { registerCommands: jest.Mock };
  let store: Map<string, string>;
  let redisFail: boolean;
  let socialConnections: { connectViaPlatformBot: jest.Mock };
  let env: Record<string, string | undefined>;

  beforeEach(() => {
    socialConnections = {
      connectViaPlatformBot: jest.fn().mockResolvedValue({ id: 'c1', alreadyConnected: false }),
    };
    env = { DISCORD_BOT_TOKEN: 'token', DISCORD_APPLICATION_ID: '999' };
    prisma = {
      discordLinkCode: {
        deleteMany: jest.fn(),
        create: jest.fn(),
        findUnique: jest.fn(),
        update: jest.fn(),
      },
      user: { findUnique: jest.fn(), updateMany: jest.fn(), update: jest.fn() },
      auditLog: { create: jest.fn() },
      $transaction: jest.fn((ops: unknown[]) => Promise.all(ops)),
    };
    salesPosts = { findAllLogsForAdmin: jest.fn() };
    discordRest = { registerCommands: jest.fn().mockResolvedValue(undefined) };
    store = new Map();
    redisFail = false;
    const guard = () => {
      if (redisFail) throw new Error('redis fora');
    };
    const redis = {
      client: {
        get: jest.fn(async (k: string) => (guard(), store.get(k) ?? null)),
        incr: jest.fn(async (k: string) => {
          guard();
          const n = Number(store.get(k) ?? 0) + 1;
          store.set(k, String(n));
          return n;
        }),
        expire: jest.fn(async () => 1),
        set: jest.fn(async (k: string, v: string) => (store.set(k, v), 'OK')),
        del: jest.fn(async (k: string) => (store.delete(k), 1)),
      },
    };

    service = new DiscordBotService(
      prisma as unknown as PrismaService,
      salesPosts as unknown as SalesPostsService,
      discordRest as unknown as DiscordRestClient,
      redis as unknown as RedisService,
      socialConnections as unknown as SocialConnectionsService,
      { get: (key: string) => env[key] } as unknown as ConfigService,
    );
  });

  describe('/conectar (bot do SIL no canal)', () => {
    // Gerencia o servidor (32) e o bot vê, envia e insere links (1024 + 2048 + 16384).
    const conectar = (over: Record<string, unknown> = {}, codigo = 'x') =>
      service.handleCommand({
        type: DiscordInteractionType.APPLICATION_COMMAND,
        id: 'i1',
        data: { name: 'conectar', options: [{ name: 'codigo', value: codigo }] },
        guild_id: '1',
        channel_id: '222',
        channel: { name: 'ofertas' },
        member: { user: { id: 'discord-user-1' }, permissions: '32' },
        app_permissions: '19456',
        ...over,
      });
    const newCode = async (userId = 'user-1') => (await service.createConnectCode(userId)).code;

    beforeEach(() => prisma.user.findUnique.mockResolvedValue({ id: 'user-1' }));

    it('conecta o canal do dono do código e gasta o código', async () => {
      const code = await newCode();

      const result = await conectar({}, code);

      expect(socialConnections.connectViaPlatformBot).toHaveBeenCalledWith(
        'user-1',
        'DISCORD',
        '222',
        'ofertas',
      );
      expect(result.data).toEqual({ content: expect.stringMatching(/Pronto/), flags: 64 });
      expect((await conectar({}, code)).data.content).toMatch(/inválido ou expirado/);
      expect(socialConnections.connectViaPlatformBot).toHaveBeenCalledTimes(1);
    });

    it.each([
      ['sem gerenciar o servidor', { member: { user: { id: 'd' }, permissions: '0' } }, /gerencia/],
      ['bot sem enviar mensagem', { app_permissions: '1024' }, /não pode publicar/],
      ['fora de um servidor', { guild_id: undefined }, /canal do seu servidor/],
    ])('recusa %s', async (_caso, over, mensagem) => {
      const code = await newCode();

      expect((await conectar(over, code)).data.content).toMatch(mensagem);
      expect(socialConnections.connectViaPlatformBot).not.toHaveBeenCalled();
    });

    it('aceita bot com permissão de administrador', async () => {
      const code = await newCode();

      expect((await conectar({ app_permissions: '8' }, code)).data.content).toMatch(/Pronto/);
    });

    it('código de outra conta responde como inválido', async () => {
      const code = await newCode('outra-conta');

      expect((await conectar({}, code)).data.content).toMatch(/inválido ou expirado/);
      expect(socialConnections.connectViaPlatformBot).not.toHaveBeenCalled();
    });

    it('repassa a mensagem do plano', async () => {
      socialConnections.connectViaPlatformBot.mockRejectedValue(
        new ForbiddenException('Seu plano não permite mais conexões'),
      );

      const result = await conectar({}, await newCode());

      expect(result.data.content).toBe('Seu plano não permite mais conexões');
    });

    it('sem o bot configurado não gera código', async () => {
      delete env.DISCORD_BOT_TOKEN;

      await expect(service.createConnectCode('user-1')).rejects.toThrow(ForbiddenException);
      expect(store.size).toBe(0);
    });
  });

  describe('/vincular', () => {
    it('vincula a conta quando o código é válido e ninguém mais usa este Discord', async () => {
      prisma.discordLinkCode.findUnique.mockResolvedValue({
        id: 'code-1',
        userId: 'user-1',
        expiresAt: new Date(Date.now() + 60_000),
        usedAt: null,
      });
      prisma.user.findUnique.mockResolvedValue(null);

      const result = await service.handleCommand({
        type: DiscordInteractionType.APPLICATION_COMMAND,
        id: 'i1',
        data: { name: 'vincular', options: [{ name: 'codigo', value: 'raw-code' }] },
        user: { id: 'discord-user-1' },
      });

      expect(prisma.user.update).toHaveBeenCalledWith({
        where: { id: 'user-1' },
        data: { discordUserId: 'discord-user-1' },
      });
      expect(result.data.content).toMatch(/Conta conectada/);
    });

    it('rejeita um código inexistente, expirado ou já usado', async () => {
      prisma.discordLinkCode.findUnique.mockResolvedValue(null);

      const result = await service.handleCommand({
        type: DiscordInteractionType.APPLICATION_COMMAND,
        id: 'i1',
        data: { name: 'vincular', options: [{ name: 'codigo', value: 'invalido' }] },
        user: { id: 'discord-user-1' },
      });

      expect(prisma.user.update).not.toHaveBeenCalled();
      expect(result.data.content).toMatch(/inválido ou expirado/);
    });

    it('recusa vincular um Discord que já pertence a outra conta', async () => {
      prisma.discordLinkCode.findUnique.mockResolvedValue({
        id: 'code-1',
        userId: 'user-1',
        expiresAt: new Date(Date.now() + 60_000),
        usedAt: null,
      });
      prisma.user.findUnique.mockResolvedValue({ id: 'user-2' });

      const result = await service.handleCommand({
        type: DiscordInteractionType.APPLICATION_COMMAND,
        id: 'i1',
        data: { name: 'vincular', options: [{ name: 'codigo', value: 'raw-code' }] },
        user: { id: 'discord-user-1' },
      });

      expect(prisma.user.update).not.toHaveBeenCalled();
      expect(result.data.content).toMatch(/já está vinculada/);
    });
  });

  describe('/vincular: trava de tentativas', () => {
    const vincular = (codigo: string) =>
      service.handleCommand({
        type: DiscordInteractionType.APPLICATION_COMMAND,
        id: 'i1',
        data: { name: 'vincular', options: [{ name: 'codigo', value: codigo }] },
        user: { id: 'discord-user-1' },
      });

    it('trava o discordUserId após 5 códigos inválidos e não consulta mais o banco', async () => {
      prisma.discordLinkCode.findUnique.mockResolvedValue(null);
      for (let i = 0; i < 5; i++) await vincular(`errado-${i}`);

      prisma.discordLinkCode.findUnique.mockClear();
      const result = await vincular('qualquer');

      expect(result.data.content).toMatch(/Muitas tentativas/);
      expect(prisma.discordLinkCode.findUnique).not.toHaveBeenCalled();
    });

    it('4 erros não travam; o 5º grava o lock com TTL de 1 h e zera a contagem', async () => {
      prisma.discordLinkCode.findUnique.mockResolvedValue(null);
      for (let i = 0; i < 4; i++) await vincular(`errado-${i}`);
      expect(store.get('discord:lock:discord-user-1')).toBeUndefined();
      expect(store.get('discord:attempts:discord-user-1')).toBe('4');

      await vincular('errado-5');
      expect(store.get('discord:lock:discord-user-1')).toBe('1');
      expect(store.has('discord:attempts:discord-user-1')).toBe(false);
    });

    it('travado, nem um código válido é consultado', async () => {
      store.set('discord:lock:discord-user-1', '1');
      const result = await vincular('valido');
      expect(result.data.content).toMatch(/Muitas tentativas/);
      expect(prisma.discordLinkCode.findUnique).not.toHaveBeenCalled();
    });

    it('falha fechada quando o Redis está fora', async () => {
      redisFail = true;
      const result = await vincular('x');

      expect(result.data.content).toMatch(/indisponível/);
      expect(prisma.discordLinkCode.findUnique).not.toHaveBeenCalled();
    });
  });

  describe('/logs', () => {
    it('só enxerga conta ativa (BR-USER-004)', async () => {
      prisma.user.findUnique.mockResolvedValue(null);

      await service.handleCommand({
        type: DiscordInteractionType.APPLICATION_COMMAND,
        id: 'i1',
        data: { name: 'logs' },
        user: { id: 'discord-user-1' },
      });

      expect(prisma.user.findUnique).toHaveBeenCalledWith({
        where: { discordUserId: 'discord-user-1', isActive: true },
        select: { role: true },
      });
    });

    it('nega quando o Discord não está vinculado a nenhuma conta', async () => {
      prisma.user.findUnique.mockResolvedValue(null);

      const result = await service.handleCommand({
        type: DiscordInteractionType.APPLICATION_COMMAND,
        id: 'i1',
        data: { name: 'logs' },
        user: { id: 'discord-user-1' },
      });

      expect(salesPosts.findAllLogsForAdmin).not.toHaveBeenCalled();
      expect(result.data.content).toMatch(/Conecte uma conta/);
    });

    it('nega quando o papel vinculado não tem acesso (ex.: USER comum)', async () => {
      prisma.user.findUnique.mockResolvedValue({ role: 'USER' });

      const result = await service.handleCommand({
        type: DiscordInteractionType.APPLICATION_COMMAND,
        id: 'i1',
        data: { name: 'logs' },
        user: { id: 'discord-user-1' },
      });

      expect(salesPosts.findAllLogsForAdmin).not.toHaveBeenCalled();
      expect(result.data.content).toMatch(/Conecte uma conta/);
    });

    it('retorna o resumo dos logs quando o papel vinculado é ANALYST', async () => {
      prisma.user.findUnique.mockResolvedValue({ role: 'ANALYST' });
      salesPosts.findAllLogsForAdmin.mockResolvedValue([
        {
          status: 'SENT',
          sentAt: new Date('2026-01-01T10:00:00Z'),
          errorMessage: null,
          connection: { platform: 'TELEGRAM' },
        },
        {
          status: 'FAILED',
          sentAt: null,
          errorMessage: 'timeout',
          connection: { platform: 'DISCORD' },
        },
      ]);

      const result = await service.handleCommand({
        type: DiscordInteractionType.APPLICATION_COMMAND,
        id: 'i1',
        data: { name: 'logs' },
        user: { id: 'discord-user-1' },
      });

      expect(result.data.content).toContain('SENT: 1');
      expect(result.data.content).toContain('FAILED: 1');
      expect(result.data.content).toContain('timeout');
    });
  });

  it('registra os slash commands no boot do módulo', async () => {
    await service.onModuleInit();
    expect(discordRest.registerCommands).toHaveBeenCalled();
  });
});
