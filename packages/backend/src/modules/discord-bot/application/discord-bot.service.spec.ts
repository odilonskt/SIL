import { DiscordBotService } from './discord-bot.service';
import { SalesPostsService } from '../../automation/sales-posts.service';
import { PrismaService } from '../../shared/prisma/prisma.service';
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

  beforeEach(() => {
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

    service = new DiscordBotService(
      prisma as unknown as PrismaService,
      salesPosts as unknown as SalesPostsService,
      discordRest as unknown as DiscordRestClient,
    );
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

  describe('/logs', () => {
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

  describe('respostas privadas (ephemeral)', () => {
    const EPHEMERAL = 64;
    const call = (data: { name: string; options?: { name: string; value: string }[] }) =>
      service.handleCommand({
        type: DiscordInteractionType.APPLICATION_COMMAND,
        id: 'i1',
        data,
        user: { id: 'discord-user-1' },
      });

    it('vincular: sucesso, código inválido, Discord de outra conta e uso sem código', async () => {
      const valid = {
        id: 'code-1',
        userId: 'user-1',
        expiresAt: new Date(Date.now() + 60_000),
        usedAt: null,
      };
      const withCode = { name: 'vincular', options: [{ name: 'codigo', value: 'c' }] };

      prisma.discordLinkCode.findUnique.mockResolvedValue(valid);
      prisma.user.findUnique.mockResolvedValue(null);
      expect((await call(withCode)).data.flags).toBe(EPHEMERAL);

      prisma.discordLinkCode.findUnique.mockResolvedValue(null);
      expect((await call(withCode)).data.flags).toBe(EPHEMERAL);

      prisma.discordLinkCode.findUnique.mockResolvedValue(valid);
      prisma.user.findUnique.mockResolvedValue({ id: 'user-2' });
      expect((await call(withCode)).data.flags).toBe(EPHEMERAL);

      expect((await call({ name: 'vincular' })).data.flags).toBe(EPHEMERAL);
    });

    it('logs (negado e com resumo), comando desconhecido e interação sem usuário', async () => {
      prisma.user.findUnique.mockResolvedValue(null);
      expect((await call({ name: 'logs' })).data.flags).toBe(EPHEMERAL);

      prisma.user.findUnique.mockResolvedValue({ role: 'ADMIN' });
      salesPosts.findAllLogsForAdmin.mockResolvedValue([]);
      expect((await call({ name: 'logs' })).data.flags).toBe(EPHEMERAL);

      expect((await call({ name: 'outro' })).data.flags).toBe(EPHEMERAL);

      const noUser = await service.handleCommand({
        type: DiscordInteractionType.APPLICATION_COMMAND,
        id: 'i1',
        data: { name: 'logs' },
      });
      expect(noUser.data.flags).toBe(EPHEMERAL);
    });
  });

  describe('/logs em servidor: só administrador do servidor', () => {
    const NOT_ADMIN = /Só administradores do servidor/;
    const inGuild = (permissions: string | undefined) =>
      service.handleCommand({
        type: DiscordInteractionType.APPLICATION_COMMAND,
        id: 'i1',
        data: { name: 'logs' },
        member: {
          user: { id: 'discord-user-1' },
          ...(permissions === undefined ? {} : { permissions }),
        },
      });

    beforeEach(() => {
      salesPosts.findAllLogsForAdmin.mockResolvedValue([]);
    });

    it.each([
      ['sem permissão nenhuma', '0'],
      ['só enviar mensagens', '3072'],
      ['Gerenciar Webhooks não basta', '536870912'],
      ['permissions ausente (falha fechada)', undefined],
      ['permissions malformada', 'abc'],
    ])(
      '%s: nega, mesmo com conta ADMIN, sem tocar no banco nem nos logs',
      async (_label, perms) => {
        prisma.user.findUnique.mockResolvedValue({ role: 'ADMIN' });

        const result = await inGuild(perms);

        expect(result.data.content).toMatch(NOT_ADMIN);
        expect(result.data.flags).toBe(64);
        expect(prisma.user.findUnique).not.toHaveBeenCalled();
        expect(salesPosts.findAllLogsForAdmin).not.toHaveBeenCalled();
      },
    );

    it('quem não é admin recebe a mesma resposta tenha ou não conta vinculada (não revela vínculo)', async () => {
      prisma.user.findUnique.mockResolvedValue(null);
      const semConta = (await inGuild('0')).data.content;
      prisma.user.findUnique.mockResolvedValue({ role: 'ADMIN' });
      const comConta = (await inGuild('0')).data.content;

      expect(semConta).toBe(comConta);
    });

    it.each([
      ['Administrador', '8'],
      ['Gerenciar Servidor', '32'],
    ])('%s do servidor com papel ANALYST vê o resumo', async (_label, perms) => {
      prisma.user.findUnique.mockResolvedValue({ role: 'ANALYST' });

      const result = await inGuild(perms);

      expect(salesPosts.findAllLogsForAdmin).toHaveBeenCalledTimes(1);
      expect(result.data.content).toMatch(/Nenhum disparo/);
    });

    it('admin do servidor SEM papel de staff na plataforma continua negado (as duas condições valem)', async () => {
      prisma.user.findUnique.mockResolvedValue({ role: 'USER' });

      const result = await inGuild('8');

      expect(result.data.content).toMatch(/Conecte uma conta/);
      expect(salesPosts.findAllLogsForAdmin).not.toHaveBeenCalled();
    });

    it('/vincular segue aberto a qualquer membro do servidor, admin ou não', async () => {
      prisma.discordLinkCode.findUnique.mockResolvedValue(null);

      const result = await service.handleCommand({
        type: DiscordInteractionType.APPLICATION_COMMAND,
        id: 'i1',
        data: { name: 'vincular', options: [{ name: 'codigo', value: 'x' }] },
        member: { user: { id: 'discord-user-1' }, permissions: '0' },
      });

      expect(result.data.content).toMatch(/inválido ou expirado/);
      expect(result.data.content).not.toMatch(NOT_ADMIN);
    });
  });

  it('registra os slash commands no boot do módulo', async () => {
    await service.onModuleInit();
    expect(discordRest.registerCommands).toHaveBeenCalled();
  });
});
