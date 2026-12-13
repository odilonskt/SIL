import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { SocialConnectionsService } from './social-connections.service';

// Segurança (BR-CHAN-019): a marca do bot da plataforma só nasce no servidor. Com ela na credencial do usuário o
// publisher usaria o token da plataforma em qualquer chat.
describe('SocialConnectionsService: marca do bot da plataforma só do servidor', () => {
  let service: SocialConnectionsService;
  let prisma: {
    socialConnection: { findFirst: jest.Mock; create: jest.Mock };
    $transaction: jest.Mock;
  };
  const planAccess = {
    assertCanUsePlatform: jest.fn(),
    assertCanCreateConnection: jest.fn(),
    assertCanUseOwnBot: jest.fn(),
  };

  beforeEach(() => {
    jest.clearAllMocks();
    prisma = {
      socialConnection: { findFirst: jest.fn(), create: jest.fn() },
      $transaction: jest.fn(),
    };
    service = new SocialConnectionsService(
      prisma as never,
      { encrypt: jest.fn((v: string) => `enc(${v})`) } as never,
      planAccess as never,
    );
  });

  it.each([
    ['Telegram', 'TELEGRAM', { viaPlatformBot: true, chatId: '@canalqualquer' }],
    ['Telegram com valor falso', 'TELEGRAM', { viaPlatformBot: false, botToken: 't', chatId: '1' }],
    [
      'Discord com webhook válido',
      'DISCORD',
      {
        webhookUrl: 'https://discord.com/api/webhooks/1/t',
        viaPlatformBot: true,
        channelId: '123456',
      },
    ],
  ])('create: credencial %s com a marca é recusada antes de gravar', async (_n, platform, cred) => {
    await expect(
      service.create('u1', {
        platform: platform as 'TELEGRAM',
        label: 'x',
        credential: JSON.stringify(cred),
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(prisma.socialConnection.create).not.toHaveBeenCalled();
  });

  it('update: credencial com a marca é recusada antes de qualquer escrita', async () => {
    await expect(
      service.update('u1', 'c1', {
        credential: JSON.stringify({ viaPlatformBot: true, chatId: '1' }),
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('update: conexão do bot da plataforma não troca credencial', async () => {
    prisma.socialConnection.findFirst.mockResolvedValue({
      platform: 'TELEGRAM',
      viaPlatformBot: true,
    });

    await expect(
      service.update('u1', 'c1', { credential: JSON.stringify({ botToken: 't', chatId: '1' }) }),
    ).rejects.toBeInstanceOf(ForbiddenException);

    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('update: conexão do bot da plataforma não reativa por PATCH (só por /conectar, que reconfere o admin)', async () => {
    prisma.socialConnection.findFirst.mockResolvedValue({
      platform: 'TELEGRAM',
      viaPlatformBot: true,
    });

    await expect(service.update('u1', 'c1', { isActive: true })).rejects.toThrow(/\/conectar/);

    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('update: pausar e renomear conexão do bot da plataforma continua permitido', async () => {
    prisma.$transaction.mockResolvedValue(undefined);
    prisma.socialConnection.findFirst.mockResolvedValue({ id: 'c1' });

    await service.update('u1', 'c1', { isActive: false, label: 'novo' });

    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    // só consulta a conexão quando a mudança pode reativar ou trocar credencial
    expect(prisma.socialConnection.findFirst).toHaveBeenCalledTimes(1);
  });
});
