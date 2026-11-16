import { NotFoundException } from '@nestjs/common';
import { ConnectionMonitorService } from './connection-monitor.service';
import { CredentialCryptoService } from '../shared/crypto/credential-crypto.service';
import { PrismaService } from '../shared/prisma/prisma.service';

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

describe('ConnectionMonitorService', () => {
  let service: ConnectionMonitorService;
  let prisma: {
    salesPostTarget: { findMany: jest.Mock };
    socialConnection: { findFirst: jest.Mock };
  };
  let crypto: { decrypt: jest.Mock };
  let fetchMock: jest.SpyInstance;

  beforeEach(() => {
    prisma = {
      salesPostTarget: { findMany: jest.fn().mockResolvedValue([]) },
      socialConnection: { findFirst: jest.fn() },
    };
    crypto = { decrypt: jest.fn() };
    service = new ConnectionMonitorService(
      prisma as unknown as PrismaService,
      crypto as unknown as CredentialCryptoService,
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

  describe('testConnection', () => {
    const setup = (platform: string, credential: object) => {
      prisma.socialConnection.findFirst.mockResolvedValue({ platform, credential: 'enc' });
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
