import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { ApiKeyRequest } from '../api-keys/guards/api-key.guard';
import { PublishGuardService } from '../automation/publish-guard.service';
import { SalesPostsService } from '../automation/sales-posts.service';
import { PlanAccessService } from '../shared/plan-access/plan-access.service';
import { PrismaService } from '../shared/prisma/prisma.service';
import { hasForeignLink } from './own-link-only';
import { PublicPostsController } from './public-posts.controller';
import { PublicPostsService } from './public-posts.service';

const SHORT = 'https://api.sil.test/r/link-1';

describe('hasForeignLink', () => {
  it.each(['Oferta boa, corre! R$ 10,90 e 1.5L', `Veja em ${SHORT}.`, `[comprar](${SHORT})`])(
    'aceita: %s',
    (text) => {
      expect(hasForeignLink(text, [SHORT])).toBe(false);
    },
  );

  it.each([
    'pegue em https://golpe.example/x',
    'pegue em bit.ly/x',
    'fale em t.me/golpe',
    'entre em discord.gg/abc',
    'golpe．example',
    'golpe\u200b.example',
    `${SHORT}@golpe.example`,
    `${SHORT}.golpe.example`,
    'tg://resolve?domain=golpe',
    'golpe\uFE0F.com/oferta',
    'golpe\u034F.com/oferta',
    'खरीदी.com/x',
    'loja❤.ws/x',
    'abra 185.199.10.20/oferta',
    'chame @canal_golpe',
    '＠canal_golpe',
    // Link mascarado do Discord com escapes de markdown no endereço.
    String.raw`[comprar](https:\/\/golpe\.example/x)`,
    String.raw`[comprar](https:\/\/golpe` + '\u200b' + String.raw`\.example)`,
    // O invisível some no filtro, mas vai no texto enviado e separa a menção.
    'oi\u200b@canal_golpe',
    'oi\u00ad@canal_golpe',
    // Sem o escape viraria "a@..." (parece e-mail): o texto como veio também é testado.
    String.raw`a\@canal_golpe`,
  ])('recusa: %s', (text) => {
    expect(hasForeignLink(text, [SHORT])).toBe(true);
  });
});

describe('PublicPostsService', () => {
  let tx: {
    salesPost: { findFirst: jest.Mock; count: jest.Mock; create: jest.Mock };
    auditLog: { create: jest.Mock };
    $executeRaw: jest.Mock;
  };
  let prisma: {
    affiliateLink: { findFirst: jest.Mock };
    socialConnection: { findMany: jest.Mock };
    $transaction: jest.Mock;
  };
  let planAccess: Record<string, jest.Mock>;
  let guard: Record<string, jest.Mock>;
  let salesPosts: { enqueueOrFail: jest.Mock };
  let service: PublicPostsService;
  const dto = { message: 'Oferta boa', affiliateLinkId: 'link-1', connectionIds: ['c1'] };
  const channel = (platform = 'TELEGRAM') => ({ id: 'c1', label: 'Ofertas', platform });

  beforeEach(() => {
    tx = {
      salesPost: {
        findFirst: jest.fn().mockResolvedValue(null),
        count: jest.fn().mockResolvedValue(0),
        create: jest.fn(({ data }) => Promise.resolve({ id: 'post-1', status: data.status })),
      },
      auditLog: { create: jest.fn() },
      $executeRaw: jest.fn(),
    };
    prisma = {
      affiliateLink: {
        findFirst: jest
          .fn()
          .mockResolvedValue({ id: 'link-1', generatedUrl: 'https://loja.test/p', product: null }),
      },
      socialConnection: { findMany: jest.fn().mockResolvedValue([channel()]) },
      $transaction: jest.fn((run) => run(tx)),
    };
    planAccess = {
      assertUserActive: jest.fn(),
      hasAutomationAccess: jest.fn().mockResolvedValue(true),
      assertCanUsePlatforms: jest.fn(),
      assertCanPublish: jest.fn(),
      getChannelPacing: jest.fn().mockResolvedValue({ maxPostsPerDay: null }),
    };
    guard = {
      assertNoDuplicate: jest.fn(),
      assertCadence: jest.fn(),
      assertDailyCap: jest.fn(),
    };
    salesPosts = { enqueueOrFail: jest.fn() };
    service = new PublicPostsService(
      prisma as unknown as PrismaService,
      planAccess as unknown as PlanAccessService,
      guard as unknown as PublishGuardService,
      salesPosts as unknown as SalesPostsService,
    );
  });

  it('rascunho: grava a chave, acrescenta o link e não enfileira', async () => {
    const result = await service.create('user-1', 'key-1', dto, 'draft');

    expect(result).toEqual({ id: 'post-1', status: 'DRAFT', duplicate: false });
    expect(tx.salesPost.create.mock.calls[0][0].data).toMatchObject({
      userId: 'user-1',
      apiKeyId: 'key-1',
      message: 'Oferta boa\n\nhttps://loja.test/p',
      status: 'DRAFT',
    });
    expect(salesPosts.enqueueOrFail).not.toHaveBeenCalled();
    expect(planAccess.assertCanPublish).not.toHaveBeenCalled();
  });

  it('publicação: passa por cota, repetição, intervalo e teto, e enfileira', async () => {
    await service.create('user-1', 'key-1', dto, 'publish');

    expect(planAccess.assertCanPublish).toHaveBeenCalledWith('user-1', tx);
    expect(guard.assertNoDuplicate).toHaveBeenCalled();
    expect(guard.assertCadence).toHaveBeenCalled();
    expect(guard.assertDailyCap).toHaveBeenCalled();
    expect(salesPosts.enqueueOrFail).toHaveBeenCalledWith('post-1');
  });

  it('repetição devolve o mesmo post sem publicar de novo', async () => {
    tx.salesPost.findFirst.mockResolvedValue({ id: 'post-0', status: 'SENT' });

    const result = await service.create('user-1', 'key-1', dto, 'publish');

    expect(result).toEqual({ id: 'post-0', status: 'SENT', duplicate: true });
    expect(tx.salesPost.create).not.toHaveBeenCalled();
    expect(salesPosts.enqueueOrFail).not.toHaveBeenCalled();
  });

  it.each(['WHATSAPP_ZAPI', 'SAAS_FEED'])('%s só aceita rascunho', async (platform) => {
    prisma.socialConnection.findMany.mockResolvedValue([channel(platform)]);

    await expect(service.create('user-1', 'key-1', dto, 'publish')).rejects.toThrow(
      ForbiddenException,
    );
    await expect(service.create('user-1', 'key-1', dto, 'draft')).resolves.toMatchObject({
      status: 'DRAFT',
    });
  });

  it('recusa endereço que não é o link do dono', async () => {
    const bad = { ...dto, message: 'clique em bit.ly/golpe' };

    await expect(service.create('user-1', 'key-1', bad, 'publish')).rejects.toThrow(
      BadRequestException,
    );
    expect(tx.salesPost.create).not.toHaveBeenCalled();
  });

  it('link ou canal de outra conta responde 404, sempre filtrando pelo dono', async () => {
    prisma.socialConnection.findMany.mockResolvedValue([]);
    await expect(service.create('user-1', 'key-1', dto, 'draft')).rejects.toThrow(
      NotFoundException,
    );
    expect(prisma.socialConnection.findMany.mock.calls[0][0].where.userId).toBe('user-1');

    prisma.affiliateLink.findFirst.mockResolvedValue(null);
    await expect(service.create('user-1', 'key-1', dto, 'draft')).rejects.toThrow(
      NotFoundException,
    );
    expect(prisma.affiliateLink.findFirst.mock.calls[0][0].where.userId).toBe('user-1');
  });

  it('sem plano com automação não escreve', async () => {
    planAccess.hasAutomationAccess.mockResolvedValue(false);

    await expect(service.create('user-1', 'key-1', dto, 'draft')).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('para de criar rascunhos quando há 20 esperando', async () => {
    tx.salesPost.count.mockResolvedValue(20);

    await expect(service.create('user-1', 'key-1', dto, 'draft')).rejects.toMatchObject({
      status: 429,
    });
  });
});

describe('PublicPostsController: nível da chave', () => {
  const service = { create: jest.fn(), listChannels: jest.fn() };
  const controller = new PublicPostsController(service as unknown as PublicPostsService);
  const request = (apiKeyWriteAccess?: string) =>
    ({ apiKeyId: 'key-1', apiKeyUserId: 'user-1', apiKeyWriteAccess }) as ApiKeyRequest;
  const dto = { message: 'm', affiliateLinkId: 'l', connectionIds: ['c'] };

  beforeEach(() => jest.clearAllMocks());

  it.each([undefined, 'NONE'])('chave %s não escreve nem lista canais', (access) => {
    expect(() => controller.createDraft(request(access), dto)).toThrow(ForbiddenException);
    expect(() => controller.publish(request(access), dto)).toThrow(ForbiddenException);
    expect(() => controller.listChannels(request(access))).toThrow(ForbiddenException);
    expect(service.create).not.toHaveBeenCalled();
  });

  it('chave de rascunho não publica', () => {
    controller.createDraft(request('DRAFT'), dto);
    expect(() => controller.publish(request('DRAFT'), dto)).toThrow(ForbiddenException);
    expect(service.create).toHaveBeenCalledTimes(1);
    expect(service.create).toHaveBeenCalledWith('user-1', 'key-1', dto, 'draft');
  });

  it('chave de publicação publica', () => {
    controller.publish(request('PUBLISH'), dto);
    expect(service.create).toHaveBeenCalledWith('user-1', 'key-1', dto, 'publish');
  });
});
