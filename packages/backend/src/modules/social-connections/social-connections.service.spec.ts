import { SocialConnectionsService } from './social-connections.service';

describe('SocialConnectionsService brand', () => {
  afterEach(() => jest.restoreAllMocks());

  it('mensagem de teste do Discord usa SIL', async () => {
    const fetchMock = jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true } as Response);
    const prisma = {
      auditLog: { create: jest.fn() },
      socialConnection: { findFirst: jest.fn().mockResolvedValue(null), create: jest.fn() },
    };
    const crypto = { encrypt: jest.fn().mockReturnValue('enc') };
    const service = new SocialConnectionsService(prisma as never, crypto as never);

    await service.createOrUpdate('u1', {
      provider: 'discord',
      credential: { webhookUrl: 'https://discord.test/hook' },
    } as never);

    const body = JSON.parse((fetchMock.mock.calls[0][1] as RequestInit).body as string);
    expect(body.content).toContain('SIL');
    expect(body.content).not.toMatch(/feedback/i);
  });
});
