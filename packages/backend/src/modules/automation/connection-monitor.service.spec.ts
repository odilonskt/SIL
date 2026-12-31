import { NotFoundException } from '@nestjs/common';
import { ConnectionMonitorService } from './connection-monitor.service';
import { CredentialCryptoService } from '../shared/crypto/credential-crypto.service';
import { PlanAccessService } from '../shared/plan-access/plan-access.service';
import { PrismaService } from '../shared/prisma/prisma.service';

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

describe('ConnectionMonitorService', () => {
  let service: ConnectionMonitorService;
  let prisma: {
    salesPostTarget: { findMany: jest.Mock; groupBy: jest.Mock };
    socialConnection: { findFirst: jest.Mock; findMany: jest.Mock };
  };
  let crypto: { decrypt: jest.Mock };
  let planAccess: { getPublicationUsage: jest.Mock; getConnectionUsage: jest.Mock };
  let fetchMock: jest.SpyInstance;

  beforeEach(() => {
    prisma = {
      salesPostTarget: {
        findMany: jest.fn().mockResolvedValue([]),
        groupBy: jest.fn().mockResolvedValue([]),
      },
      socialConnection: { findFirst: jest.fn(), findMany: jest.fn().mockResolvedValue([]) },
    };
    crypto = { decrypt: jest.fn() };
    planAccess = {
      getPublicationUsage: jest.fn().mockResolvedValue({ used: 0, limit: null, extra: 0 }),
      getConnectionUsage: jest.fn().mockResolvedValue({ used: 0, limit: null }),
    };
    service = new ConnectionMonitorService(
      prisma as unknown as PrismaService,
      crypto as unknown as CredentialCryptoService,
      planAccess as unknown as PlanAccessService,
    );
    fetchMock = jest.spyOn(global, 'fetch');
  });
  afterEach(() => fetchMock.mockRestore());

  describe('findLogs', () => {
    it('escopa pelo dono da conexão e do post e aplica os filtros', async () => {
      await service.findLogs('u1', { connectionId: 'c1', platform: 'TELEGRAM', status: 'FAILED' });
      expect(prisma.salesPostTarget.findMany.mock.calls[0][0].where).toEqual({
        connection: { userId: 'u1', platform: 'TELEGRAM' },
        salesPost: { userId: 'u1' },
        connectionId: 'c1',
        status: 'FAILED',
      });
    });

    it('ordena pela data do post (id é UUID, não cronológico)', async () => {
      await service.findLogs('u1', {});
      expect(prisma.salesPostTarget.findMany.mock.calls[0][0].orderBy).toEqual([
        { salesPost: { createdAt: 'desc' } },
        { id: 'desc' },
      ]);
    });

    it('não seleciona credencial e encurta a mensagem', async () => {
      prisma.salesPostTarget.findMany.mockResolvedValue([
        {
          id: 't',
          status: 'SENT',
          salesPost: { id: 'p', createdAt: new Date(), message: 'a'.repeat(300) },
        },
      ]);
      const [row] = await service.findLogs('u1', {});
      expect(JSON.stringify(prisma.salesPostTarget.findMany.mock.calls[0][0].select)).not.toContain(
        'credential',
      );
      expect(row.salesPost.message).toHaveLength(140);
    });
  });

  describe('summary', () => {
    const conn = (id: string) => ({ id, platform: 'TELEGRAM', label: id, isActive: true });

    it('escopa pelo dono, na janela pedida, e não seleciona credencial', async () => {
      await service.summary('u1', 7);
      const { where } = prisma.salesPostTarget.groupBy.mock.calls[0][0];
      expect(where.connection).toEqual({ userId: 'u1' });
      expect(where.salesPost.userId).toBe('u1');
      expect(where.salesPost.createdAt.gte).toBeInstanceOf(Date);
      expect(prisma.socialConnection.findMany.mock.calls[0][0].where).toEqual({ userId: 'u1' });
      expect(
        JSON.stringify(prisma.socialConnection.findMany.mock.calls[0][0].select),
      ).not.toContain('credential');
    });

    it('soma por bot, calcula a taxa de sucesso e pega o último erro', async () => {
      const sentAt = new Date('2026-11-10T10:00:00Z');
      prisma.socialConnection.findMany.mockResolvedValue([conn('a'), conn('b')]);
      prisma.salesPostTarget.groupBy.mockResolvedValue([
        { connectionId: 'a', status: 'SENT', _count: { _all: 3 }, _max: { sentAt } },
        { connectionId: 'a', status: 'FAILED', _count: { _all: 1 }, _max: { sentAt: null } },
        { connectionId: 'a', status: 'SCHEDULED', _count: { _all: 2 }, _max: { sentAt: null } },
      ]);
      // 1ª chamada: envios recentes (falhas seguidas e último erro); 2ª: alvos com clique.
      prisma.salesPostTarget.findMany
        .mockResolvedValueOnce([
          { connectionId: 'a', status: 'FAILED', errorMessage: 'token recusado' },
          { connectionId: 'a', status: 'FAILED', errorMessage: 'erro antigo' },
          { connectionId: 'a', status: 'SENT', errorMessage: null },
          { connectionId: 'a', status: 'FAILED', errorMessage: 'falha velha' },
        ])
        .mockResolvedValueOnce([
          { connectionId: 'a', _count: { clicks: 4 } },
          { connectionId: 'a', _count: { clicks: 3 } },
        ]);
      const result = await service.summary('u1', 30);
      expect(result.bots[0]).toMatchObject({
        sent: 3,
        failed: 1,
        pending: 2,
        successRate: 75,
        lastSentAt: sentAt,
        lastError: 'token recusado',
        consecutiveFailures: 2,
        clicks: 7,
      });
      expect(result.bots[1]).toMatchObject({
        sent: 0,
        failed: 0,
        successRate: null,
        lastError: null,
        clicks: 0,
      });
      expect(result.totals).toEqual({ sent: 3, failed: 1, pending: 2, clicks: 7 });
      expect(result.periodDays).toBe(30);
    });

    it('zera as falhas seguidas quando o último envio deu certo', async () => {
      prisma.socialConnection.findMany.mockResolvedValue([conn('a')]);
      prisma.salesPostTarget.findMany
        .mockResolvedValueOnce([
          { connectionId: 'a', status: 'SENT', errorMessage: null },
          { connectionId: 'a', status: 'FAILED', errorMessage: 'erro antigo' },
        ])
        .mockResolvedValueOnce([]);
      const result = await service.summary('u1', 30);
      expect(result.bots[0].consecutiveFailures).toBe(0);
    });

    it('conta só cliques humanos, de alvos do próprio usuário', async () => {
      await service.summary('u1', 30);
      const clickQuery = prisma.salesPostTarget.findMany.mock.calls[1][0];
      expect(clickQuery.where.connection).toEqual({ userId: 'u1' });
      expect(clickQuery.where.salesPost.userId).toBe('u1');
      expect(clickQuery.where.clicks).toEqual({ some: { isBot: false } });
      expect(clickQuery.select._count.select.clicks.where).toEqual({ isBot: false });
    });

    it('devolve o consumo da cota do plano do próprio usuário', async () => {
      planAccess.getPublicationUsage.mockResolvedValue({ used: 12, limit: 50, extra: 30 });
      const result = await service.summary('u1', 30);
      expect(planAccess.getPublicationUsage).toHaveBeenCalledWith('u1');
      expect(result.usage).toEqual({ used: 12, limit: 50, extra: 30 });
      planAccess.getConnectionUsage.mockResolvedValue({ used: 2, limit: 5 });
      expect((await service.summary('u1', 30)).connectionUsage).toEqual({ used: 2, limit: 5 });
    });
  });

  describe('testConnection', () => {
    const setup = (platform: string, credential: object, viaPlatformBot = false) => {
      prisma.socialConnection.findFirst.mockResolvedValue({
        platform,
        credential: 'enc',
        viaPlatformBot,
      });
      crypto.decrypt.mockReturnValue(JSON.stringify(credential));
    };

    it('404 para conexão de outro usuário', async () => {
      prisma.socialConnection.findFirst.mockResolvedValue(null);
      await expect(service.testConnection('u1', 'x')).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.socialConnection.findFirst.mock.calls[0][0].where).toEqual({
        id: 'x',
        userId: 'u1',
      });
    });

    it('plataforma sem teste devolve supported=false e não chama a rede', async () => {
      setup('DISCORD', {});
      expect(await service.testConnection('u1', 'x')).toMatchObject({
        supported: false,
        ok: false,
      });
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('Discord pelo bot do SIL: só lê o canal, com o token do ambiente', async () => {
      setup('DISCORD', { viaPlatformBot: true, chatId: '123' }, true);
      const withConfig = new ConnectionMonitorService(
        prisma as unknown as PrismaService,
        crypto as unknown as CredentialCryptoService,
        planAccess as unknown as PlanAccessService,
        { get: jest.fn().mockReturnValue('PLATFORM') } as never,
      );
      fetchMock.mockResolvedValueOnce(json({ id: '123' }));
      expect(await withConfig.testConnection('u1', 'x')).toMatchObject({ ok: true });
      expect(String(fetchMock.mock.calls[0][0])).toBe('https://discord.com/api/v10/channels/123');

      fetchMock.mockResolvedValueOnce(json({}, 403));
      const denied = await withConfig.testConnection('u1', 'x');
      expect(denied).toMatchObject({ supported: true, ok: false });
      expect(JSON.stringify(denied)).not.toContain('PLATFORM');
    });

    it('Telegram: administrador com can_post_messages passa', async () => {
      setup('TELEGRAM', { botToken: 'T', chatId: '-100' });
      fetchMock
        .mockResolvedValueOnce(json({ ok: true, result: { id: 77 } }))
        .mockResolvedValueOnce(
          json({ ok: true, result: { status: 'administrator', can_post_messages: true } }),
        );
      expect(await service.testConnection('u1', 'x')).toMatchObject({ ok: true });
      expect(String(fetchMock.mock.calls[1][0])).toContain('getChatMember?chat_id=-100&user_id=77');
    });

    it('Telegram pelo bot da plataforma: testa com o token do ambiente (BR-CHAN-019)', async () => {
      setup('TELEGRAM', { viaPlatformBot: true, chatId: '-100' }, true);
      const withConfig = new ConnectionMonitorService(
        prisma as unknown as PrismaService,
        crypto as unknown as CredentialCryptoService,
        planAccess as unknown as PlanAccessService,
        { get: jest.fn().mockReturnValue('PLATFORM') } as never,
      );
      fetchMock
        .mockResolvedValueOnce(json({ ok: true, result: { id: 77 } }))
        .mockResolvedValueOnce(json({ ok: true, result: { status: 'administrator' } }));

      expect(await withConfig.testConnection('u1', 'x')).toMatchObject({ ok: true });
      expect(String(fetchMock.mock.calls[0][0])).toContain('/botPLATFORM/getMe');
    });

    it('credencial com viaPlatformBot mas conexão não verificada: não usa o token do SIL', async () => {
      setup('TELEGRAM', { viaPlatformBot: true, chatId: '-100' }, false);
      const withConfig = new ConnectionMonitorService(
        prisma as unknown as PrismaService,
        crypto as unknown as CredentialCryptoService,
        planAccess as unknown as PlanAccessService,
        { get: jest.fn().mockReturnValue('PLATFORM') } as never,
      );

      expect(await withConfig.testConnection('u1', 'x')).toMatchObject({ ok: false });
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('Telegram pelo bot da plataforma sem token no ambiente não chama a rede', async () => {
      setup('TELEGRAM', { viaPlatformBot: true, chatId: '-100' }, true);

      expect(await service.testConnection('u1', 'x')).toMatchObject({ ok: false });
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('Telegram: membro comum é recusado com a causa', async () => {
      setup('TELEGRAM', { botToken: 'T', chatId: '-100' });
      fetchMock
        .mockResolvedValueOnce(json({ ok: true, result: { id: 77 } }))
        .mockResolvedValueOnce(json({ ok: true, result: { status: 'member' } }));
      const result = await service.testConnection('u1', 'x');
      expect(result.ok).toBe(false);
      expect(result.message).toMatch(/administrador/);
    });

    it('Telegram: token recusado e rede fora do ar', async () => {
      setup('TELEGRAM', { botToken: 'T', chatId: '-100' });
      fetchMock.mockResolvedValueOnce(json({ ok: false }, 401));
      expect((await service.testConnection('u1', 'x')).message).toMatch(/Token/);
      fetchMock.mockRejectedValueOnce(new Error('boom'));
      expect((await service.testConnection('u1', 'x')).message).toMatch(/rede/);
    });

    it('nunca devolve o token do bot', async () => {
      setup('TELEGRAM', { botToken: 'SEGREDO', chatId: '-100' });
      fetchMock.mockResolvedValueOnce(json({ ok: false }, 401));
      expect(JSON.stringify(await service.testConnection('u1', 'x'))).not.toContain('SEGREDO');
    });

    it('WhatsApp: CONNECTED passa, outro status falha', async () => {
      setup('WHATSAPP', { phoneNumberId: '123', accessToken: 'A', to: '1' });
      fetchMock.mockResolvedValueOnce(json({ status: 'CONNECTED' }));
      expect(await service.testConnection('u1', 'x')).toMatchObject({ ok: true });
      fetchMock.mockResolvedValueOnce(json({ status: 'DISCONNECTED' }));
      expect(await service.testConnection('u1', 'x')).toMatchObject({ ok: false });
    });
  });
});
