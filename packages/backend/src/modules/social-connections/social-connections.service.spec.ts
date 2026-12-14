import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { SocialConnectionsService } from './social-connections.service';

describe('SocialConnectionsService brand', () => {
  afterEach(() => jest.restoreAllMocks());

  it('mensagem de teste do Discord usa SIL', async () => {
    const fetchMock = jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true } as Response);
    const prisma: Record<string, unknown> = {
      auditLog: { create: jest.fn() },
      socialConnection: { findFirst: jest.fn().mockResolvedValue(null), create: jest.fn() },
      $transaction: jest.fn((callback: (tx: unknown) => unknown) => callback(prisma)),
    };
    const crypto = { encrypt: jest.fn().mockReturnValue('enc') };
    const planAccess = {
      assertCanCreateConnection: jest.fn().mockResolvedValue(undefined),
      assertCanUseOwnBot: jest.fn().mockResolvedValue(undefined),
    };
    const service = new SocialConnectionsService(
      prisma as never,
      crypto as never,
      planAccess as never,
    );

    await service.createOrUpdate('u1', {
      provider: 'discord',
      credential: { webhookUrl: 'https://discord.com/api/webhooks/1/token' },
    } as never);

    const body = JSON.parse((fetchMock.mock.calls[0][1] as RequestInit).body as string);
    expect(body.content).toContain('SIL');
    expect(body.content).not.toMatch(/feedback/i);
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ redirect: 'manual' });
  });

  it.each([
    'http://localhost:9000/hook',
    'https://169.254.169.254/api/webhooks/1/x',
    'https://discord.com.evil.example/api/webhooks/1/x',
  ])(
    'webhook fora do Discord (%s): 400 sem requisição de saída nem gravação (#28)',
    async (webhookUrl) => {
      const fetchMock = jest.spyOn(global, 'fetch');
      const prisma = {
        auditLog: { create: jest.fn() },
        socialConnection: { findFirst: jest.fn().mockResolvedValue(null), create: jest.fn() },
      };
      const service = new SocialConnectionsService(
        prisma as never,
        { encrypt: jest.fn() } as never,
        { assertCanCreateConnection: jest.fn(), assertCanUseOwnBot: jest.fn() } as never,
      );

      await expect(
        service.createOrUpdate('u1', { provider: 'discord', credential: { webhookUrl } } as never),
      ).rejects.toThrow(BadRequestException);

      expect(fetchMock).not.toHaveBeenCalled();
      expect(prisma.socialConnection.create).not.toHaveBeenCalled();
    },
  );

  it('plano sem bot próprio (BR-CHAN-020): 403 sem testar o token nem gravar', async () => {
    const fetchMock = jest.spyOn(global, 'fetch');
    const prisma = {
      auditLog: { create: jest.fn() },
      socialConnection: { findFirst: jest.fn(), create: jest.fn() },
    };
    const service = new SocialConnectionsService(
      prisma as never,
      { encrypt: jest.fn() } as never,
      {
        assertCanCreateConnection: jest.fn(),
        assertCanUseOwnBot: jest.fn().mockRejectedValue(new ForbiddenException('bot próprio')),
      } as never,
    );

    await expect(
      service.createOrUpdate('u1', {
        provider: 'discord',
        credential: { webhookUrl: 'https://discord.com/api/webhooks/1/token' },
      } as never),
    ).rejects.toThrow(ForbiddenException);

    expect(fetchMock).not.toHaveBeenCalled();
    expect(prisma.socialConnection.create).not.toHaveBeenCalled();
  });
});

describe('SocialConnectionsService: viaPlatformBot não vem do cliente (BR-CHAN-019)', () => {
  afterEach(() => jest.restoreAllMocks());

  it('descarta viaPlatformBot da credencial e nunca reaproveita a conexão do bot do SIL', async () => {
    jest
      .spyOn(global, 'fetch')
      .mockResolvedValue({ ok: true, json: async () => ({ result: { id: 7 } }) } as Response);
    const prisma: Record<string, unknown> = {
      auditLog: { create: jest.fn() },
      socialConnection: { findFirst: jest.fn().mockResolvedValue(null), create: jest.fn() },
      $transaction: jest.fn((callback: (tx: unknown) => unknown) => callback(prisma)),
    };
    const crypto = { encrypt: jest.fn().mockReturnValue('enc') };
    const service = new SocialConnectionsService(
      prisma as never,
      crypto as never,
      {
        assertCanCreateConnection: jest.fn(),
        assertCanUseOwnBot: jest.fn(),
      } as never,
    );

    await service.createOrUpdate('u1', {
      provider: 'telegram',
      credential: { botToken: 't', chatId: '123', viaPlatformBot: true },
    } as never);

    expect(JSON.parse(crypto.encrypt.mock.calls[0][0] as string)).toEqual({
      botToken: 't',
      chatId: '123',
    });
    expect(
      (prisma.socialConnection as { findFirst: jest.Mock }).findFirst.mock.calls[0][0].where,
    ).toMatchObject({ userId: 'u1', viaPlatformBot: false });
  });

  it('com só a linha do bot do SIL existente, não a sobrescreve: cria outra', async () => {
    jest
      .spyOn(global, 'fetch')
      .mockResolvedValue({ ok: true, json: async () => ({ result: { id: 7 } }) } as Response);
    const rows = [{ id: 'bot-sil', userId: 'u1', platform: 'TELEGRAM', viaPlatformBot: true }];
    const socialConnection = {
      // Honra o filtro do `where`, como o banco faria.
      findFirst: jest.fn(
        async ({ where }: { where: { viaPlatformBot?: boolean } }) =>
          rows.find((row) => row.viaPlatformBot === where.viaPlatformBot) ?? null,
      ),
      update: jest.fn(),
      create: jest.fn().mockResolvedValue({ id: 'nova' }),
    };
    const prisma: Record<string, unknown> = {
      auditLog: { create: jest.fn() },
      socialConnection,
      $transaction: jest.fn((callback: (tx: unknown) => unknown) => callback(prisma)),
    };
    const service = new SocialConnectionsService(
      prisma as never,
      { encrypt: jest.fn().mockReturnValue('enc') } as never,
      { assertCanCreateConnection: jest.fn(), assertCanUseOwnBot: jest.fn() } as never,
    );

    await service.createOrUpdate('u1', {
      provider: 'telegram',
      credential: { botToken: 't', chatId: '123' },
    } as never);

    expect(socialConnection.update).not.toHaveBeenCalled();
    expect(socialConnection.create).toHaveBeenCalled();
  });
});

describe('SocialConnectionsService.delete (#70)', () => {
  const build = ({ owned = true, scheduled = 0, active = 0 } = {}) => {
    const prisma = {
      auditLog: { create: jest.fn() },
      socialConnection: {
        findFirst: jest.fn().mockResolvedValue(owned ? { id: 'c1' } : null),
        delete: jest.fn().mockResolvedValue({ id: 'c1' }),
      },
      salesPostTarget: { count: jest.fn().mockResolvedValue(scheduled) },
      campaign: {
        count: jest.fn().mockResolvedValue(active),
        findMany: jest.fn().mockResolvedValue([]),
        update: jest.fn(),
      },
      offerMonitor: { count: jest.fn().mockResolvedValue(0) },
    };
    const service = new SocialConnectionsService(
      prisma as never,
      { encrypt: jest.fn() } as never,
      { assertCanCreateConnection: jest.fn(), assertCanUseOwnBot: jest.fn() } as never,
    );
    return { service, prisma };
  };

  it.each([
    ['envio agendado', { scheduled: 1 }],
    ['campanha ativa', { active: 1 }],
  ])('devolve 409 e não audita nem apaga com %s', async (_nome, usage) => {
    const { service, prisma } = build(usage);

    await expect(service.delete('user-1', 'c1')).rejects.toBeInstanceOf(ConflictException);

    expect(prisma.auditLog.create).not.toHaveBeenCalled();
    expect(prisma.socialConnection.delete).not.toHaveBeenCalled();
  });

  it('apaga e audita a revogação quando o canal não está em uso', async () => {
    const { service, prisma } = build();

    await service.delete('user-1', 'c1');

    expect(prisma.auditLog.create).toHaveBeenCalledTimes(1);
    expect(prisma.socialConnection.delete).toHaveBeenCalledWith({ where: { id: 'c1' } });
  });

  it('conexão de outro usuário segue sendo 404, sem consultar o uso (não revela nada)', async () => {
    const { service, prisma } = build({ owned: false });

    await expect(service.delete('user-2', 'c1')).rejects.toBeInstanceOf(NotFoundException);

    expect(prisma.salesPostTarget.count).not.toHaveBeenCalled();
  });

  describe('teste de conexão do Telegram', () => {
    afterEach(() => jest.restoreAllMocks());
    const json = (body: unknown, ok = true) => ({ ok, json: async () => body }) as Response;

    const run = async (chatId: string, replies: Response[]) => {
      const fetchMock = jest.spyOn(global, 'fetch');
      replies.forEach((reply) => fetchMock.mockResolvedValueOnce(reply));
      const prisma = {
        auditLog: { create: jest.fn() },
        socialConnection: { findFirst: jest.fn().mockResolvedValue(null), create: jest.fn() },
        $transaction: jest.fn((callback: (tx: unknown) => unknown) => callback(prisma)),
      };
      const service = new SocialConnectionsService(
        prisma as never,
        { encrypt: jest.fn().mockReturnValue('enc') } as never,
        {
          assertCanCreateConnection: jest.fn().mockResolvedValue(undefined),
          assertCanUseOwnBot: jest.fn().mockResolvedValue(undefined),
        } as never,
      );
      const result = service.createOrUpdate('u1', {
        provider: 'telegram',
        credential: { botToken: '1:SEGREDO', chatId },
      } as never);
      return { result, fetchMock, prisma };
    };
    const me = json({ result: { id: 99, first_name: 'Bot' } });

    it('bot admin no grupo: conecta (getChatMember com o id do bot)', async () => {
      const { result, fetchMock } = await run('-1001', [
        me,
        json({ result: { status: 'administrator' } }),
      ]);
      await result;
      const calls = fetchMock.mock.calls;
      expect(calls[1]).toBeDefined();
      expect(calls[1][0]).toContain('getChatMember?chat_id=-1001&user_id=99');
    });

    it('admin de canal sem can_post_messages: recusa sem gravar', async () => {
      const { result, prisma } = await run('@canal', [
        me,
        json({ result: { status: 'administrator', can_post_messages: false } }),
      ]);
      await expect(result).rejects.toThrow(/permissão para publicar/);
      expect(prisma.socialConnection.create).not.toHaveBeenCalled();
    });

    it('bot apenas membro: 400 com mensagem fixa, sem gravar', async () => {
      const { result, prisma } = await run('-1001', [me, json({ result: { status: 'member' } })]);
      await expect(result).rejects.toThrow(/administrador/);
      expect(prisma.socialConnection.create).not.toHaveBeenCalled();
    });

    it('bot fora do chat (API recusa): 400 sem vazar token', async () => {
      const { result } = await run('-1001', [me, json({ description: 'chat not found' }, false)]);
      const error = await result.catch((e: Error) => e);
      expect(String((error as Error).message)).toMatch(/não encontrou o chat/);
      expect(String((error as Error).message)).not.toMatch(/SEGREDO|chat not found/);
    });

    it('getMe sem id do bot: recusa em vez de pular a checagem de admin', async () => {
      const { result, prisma } = await run('-1001', [json({ result: { first_name: 'Bot' } })]);
      await expect(result).rejects.toThrow(/Resposta inesperada/);
      expect(prisma.socialConnection.create).not.toHaveBeenCalled();
    });

    it('canal com @username: getChatMember (não é chat privado) e creator vale como admin', async () => {
      const { result, fetchMock } = await run('@meucanal', [
        me,
        json({ result: { status: 'creator' } }),
      ]);
      await result;
      const calls = fetchMock.mock.calls;
      expect(calls[1][0]).toContain('getChatMember?chat_id=%40meucanal&user_id=99');
    });

    it('chat privado: só confere que o bot alcança o chat (getChat)', async () => {
      const { result, fetchMock } = await run('555', [me, json({ result: { id: 555 } })]);
      await result;
      const calls = fetchMock.mock.calls;
      expect(calls[1][0]).toContain('getChat?chat_id=555');
    });
  });
});
