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

  it('registra os slash commands no boot do módulo', async () => {
    await service.onModuleInit();
    expect(discordRest.registerCommands).toHaveBeenCalled();
  });
});
