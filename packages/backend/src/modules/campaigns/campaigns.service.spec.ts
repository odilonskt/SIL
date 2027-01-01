import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PublishGuardService } from '../automation/publish-guard.service';
import { PublisherRegistryService } from '../automation/publishers/publisher-registry.service';
import { CredentialCryptoService } from '../shared/crypto/credential-crypto.service';
import { PlanAccessService } from '../shared/plan-access/plan-access.service';
import { PrismaService } from '../shared/prisma/prisma.service';
import { PublicationMessageService } from '../content/publication-message.service';
import { ChannelSignatureService } from '../content/channel-signature.service';
import { RedisService } from '../shared/redis/redis.service';
import { CampaignsService } from './campaigns.service';
import { CampaignQueueService } from './queue/campaign-queue.service';

interface PrismaMock {
  product: { findMany: jest.Mock };
  campaign: { create: jest.Mock; findFirst: jest.Mock; findMany: jest.Mock; updateMany: jest.Mock };
  notification: { create: jest.Mock };
  contentTemplate: { findFirst: jest.Mock };
  socialConnection: { findFirst: jest.Mock; findMany: jest.Mock };
  channelList: { findFirst: jest.Mock };
  campaignChannel: { deleteMany: jest.Mock; createMany: jest.Mock };
  salesPost: {
    create: jest.Mock;
    findFirst: jest.Mock;
    findMany: jest.Mock;
    update: jest.Mock;
    count: jest.Mock;
  };
  salesPostTarget: { updateMany: jest.Mock; findMany: jest.Mock; update: jest.Mock };
  auditLog: { create: jest.Mock };
  feedback: { groupBy: jest.Mock };
  coupon: { findMany: jest.Mock };
  $executeRaw: jest.Mock;
  $transaction: jest.Mock;
}

const BASE_CAMPAIGN = {
  id: 'camp-1',
  userId: 'user-1',
  status: 'ACTIVE',
  approvalMode: 'SEMI_AUTOMATIC',
  intervalMinutes: 60,
  minPrice: null,
  maxPrice: null,
  minDiscountPercent: null,
  minRating: null,
  repeatCooldownHours: 24,
  connectionId: 'conn-1',
  // Forma segura do detalhe: a credencial nunca vem junto (runOnce a busca por consulta própria).
  connection: { id: 'conn-1', platform: 'TELEGRAM', label: 'Canal', isActive: true },
  channels: [] as {
    connection: { id: string; platform: string; label: string; isActive: boolean };
  }[],
  template: { body: '{nome} {link}' },
  products: [
    {
      product: {
        id: 'prod-1',
        name: 'Produto',
        description: 'desc',
        status: 'APPROVED',
        price: 100,
        originalPrice: null,
        // Link do próprio dono: sem ele o produto não é elegível (#125).
        affiliateLinks: [
          {
            id: 'l1',
            userId: 'user-1',
            marketplace: 'AMAZON',
            generatedUrl: 'https://loja.example/aff/l1',
            couponId: null,
          },
        ],
      },
    },
  ],
};

/** Estreita o retorno do runOnce para o caso publicado; falha o teste se a execução foi pulada. */
function posted<T extends { outcome: string }>(result: T): Extract<T, { outcome: 'POSTED' }> {
  if (result.outcome !== 'POSTED') {
    throw new Error(`execução pulada: ${JSON.stringify(result)}`);
  }
  return result as Extract<T, { outcome: 'POSTED' }>;
}

describe('CampaignsService', () => {
  let service: CampaignsService;
  let prisma: PrismaMock;
  let planAccess: {
    hasAutomationAccess: jest.Mock;
    assertUserActive: jest.Mock;
    assertCanPublish: jest.Mock;
    getChannelPacing: jest.Mock;
    getEnabledPlatforms: jest.Mock;
    assertCanActivateBot: jest.Mock;
  };
  let publishGuard: { blockedChannels: jest.Mock };
  let campaignQueue: {
    upsertRepeatable: jest.Mock;
    removeRepeatable: jest.Mock;
    enqueueRunNow: jest.Mock;
  };
  let publisherRegistry: { resolve: jest.Mock };
  let credentialCrypto: { decrypt: jest.Mock };
  let signatures: { resolveForTarget: jest.Mock };
  let redis: { claimOnce: jest.Mock; release: jest.Mock };
  let module: TestingModule;

  beforeEach(async () => {
    prisma = {
      product: { findMany: jest.fn() },
      campaign: {
        create: jest.fn(),
        findFirst: jest.fn(),
        findMany: jest.fn(),
        updateMany: jest.fn(),
      },
      contentTemplate: { findFirst: jest.fn() },
      socialConnection: {
        findFirst: jest.fn(),
        // Dono das conexões pedidas e, no envio, a credencial cifrada de cada uma.
        findMany: jest.fn((args: { where: { id: { in: string[] } } }) =>
          Promise.resolve(
            args.where.id.in.map((id) => ({
              id,
              platform: 'TELEGRAM',
              credential: 'enc',
              viaPlatformBot: true,
            })),
          ),
        ),
      },
      channelList: { findFirst: jest.fn() },
      campaignChannel: { deleteMany: jest.fn(), createMany: jest.fn() },
      salesPost: {
        create: jest.fn(),
        findFirst: jest.fn(),
        findMany: jest.fn().mockResolvedValue([]),
        update: jest.fn((args: { where: { id: string }; data: { status: string } }) =>
          Promise.resolve({ id: args.where.id, message: 'Produto', status: args.data.status }),
        ),
        count: jest.fn().mockResolvedValue(0),
      },
      salesPostTarget: {
        updateMany: jest.fn(),
        // Alvos ainda SCHEDULED para enviar; sem esse filtro, o status que cada alvo recebeu nos `update`.
        findMany: jest.fn((args: { where: { status?: string } }) =>
          Promise.resolve(
            args.where.status === 'SCHEDULED'
              ? [{ id: 'target-1', connectionId: 'conn-1', message: 'Produto' }]
              : prisma.salesPostTarget.update.mock.calls.map(
                  ([arg]: [{ data: { status: string } }]) => ({ status: arg.data.status }),
                ),
          ),
        ),
        update: jest.fn(),
      },
      auditLog: { create: jest.fn() },
      notification: { create: jest.fn() },
      feedback: { groupBy: jest.fn() },
      coupon: { findMany: jest.fn().mockResolvedValue([]) },
      $executeRaw: jest.fn().mockResolvedValue(1),
      // O próprio mock faz o papel do `tx` na forma com callback.
      $transaction: jest.fn((cb: (tx: unknown) => unknown) => cb(prisma)),
    };
    planAccess = {
      hasAutomationAccess: jest.fn(),
      assertUserActive: jest.fn().mockResolvedValue(undefined),
      assertCanPublish: jest.fn().mockResolvedValue(undefined),
      getChannelPacing: jest
        .fn()
        .mockResolvedValue({ maxPostsPerDay: null, minIntervalMinutes: null }),
      // `null` = sem decisão por plataforma.
      getEnabledPlatforms: jest.fn().mockResolvedValue(null),
      assertCanActivateBot: jest.fn().mockResolvedValue(undefined),
    };
    publishGuard = { blockedChannels: jest.fn().mockResolvedValue(new Map()) };
    campaignQueue = {
      upsertRepeatable: jest.fn(),
      removeRepeatable: jest.fn(),
      enqueueRunNow: jest.fn().mockResolvedValue('manual-camp-1-uuid'),
    };
    publisherRegistry = { resolve: jest.fn() };
    credentialCrypto = { decrypt: jest.fn().mockReturnValue('decrypted') };
    signatures = { resolveForTarget: jest.fn().mockResolvedValue('') };
    redis = { claimOnce: jest.fn().mockResolvedValue(true), release: jest.fn() };

    module = await Test.createTestingModule({
      providers: [
        CampaignsService,
        { provide: PrismaService, useValue: prisma },
        { provide: PlanAccessService, useValue: planAccess },
        { provide: PublishGuardService, useValue: publishGuard },
        { provide: PublisherRegistryService, useValue: publisherRegistry },
        { provide: CampaignQueueService, useValue: campaignQueue },
        { provide: CredentialCryptoService, useValue: credentialCrypto },
        { provide: RedisService, useValue: redis },
        PublicationMessageService,
        { provide: ChannelSignatureService, useValue: signatures },
      ],
    }).compile();

    service = module.get<CampaignsService>(CampaignsService);
  });

  describe('create', () => {
    it('lança NotFoundException quando o template não pertence ao usuário', async () => {
      prisma.contentTemplate.findFirst.mockResolvedValue(null);

      await expect(
        service.create('user-1', {
          name: 'x',
          templateId: 'other-users-template',
          connectionId: 'conn-1',
          intervalMinutes: 60,
          productIds: ['prod-1'],
        }),
      ).rejects.toThrow(NotFoundException);
      expect(prisma.campaign.create).not.toHaveBeenCalled();
    });

    it('lança NotFoundException quando a conexão não pertence ao usuário', async () => {
      prisma.contentTemplate.findFirst.mockResolvedValue({ id: 'template-1' });
      prisma.socialConnection.findFirst.mockResolvedValue(null);
      prisma.socialConnection.findMany.mockResolvedValue([]);

      await expect(
        service.create('user-1', {
          name: 'x',
          templateId: 'template-1',
          connectionId: 'other-users-connection',
          intervalMinutes: 60,
          productIds: ['prod-1'],
        }),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('findOne / update (escopo por dono)', () => {
    it('lança NotFoundException pra uma campanha de outro usuário', async () => {
      prisma.campaign.findFirst.mockResolvedValue(null);

      await expect(service.findOne('user-1', 'other-users-campaign')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('lança NotFoundException ao editar uma campanha de outro usuário (escrita escopada)', async () => {
      prisma.campaign.findFirst.mockResolvedValue({ ...BASE_CAMPAIGN, status: 'ACTIVE' });
      prisma.campaign.updateMany.mockResolvedValue({ count: 0 });

      await expect(service.update('user-2', 'camp-1', { intervalMinutes: 120 })).rejects.toThrow(
        NotFoundException,
      );
      expect(prisma.campaign.updateMany).toHaveBeenCalledWith({
        where: { id: 'camp-1', userId: 'user-2' },
        data: { intervalMinutes: 120 },
      });
    });

    it('ao editar uma campanha ACTIVE, ressincroniza o scheduler com o novo intervalo', async () => {
      prisma.campaign.findFirst
        .mockResolvedValueOnce({ ...BASE_CAMPAIGN, status: 'ACTIVE' })
        .mockResolvedValueOnce({
          ...BASE_CAMPAIGN,
          intervalMinutes: 120,
          approvalMode: 'AUTOMATIC',
        });
      prisma.campaign.updateMany.mockResolvedValue({ count: 1 });

      await service.update('user-1', 'camp-1', { intervalMinutes: 120 });

      expect(campaignQueue.upsertRepeatable).toHaveBeenCalledWith('camp-1', 120);
      expect(campaignQueue.removeRepeatable).not.toHaveBeenCalled();
    });

    it('ao mudar uma campanha ACTIVE pra modo MANUAL, remove o scheduler em vez de reagendar', async () => {
      prisma.campaign.findFirst
        .mockResolvedValueOnce({ ...BASE_CAMPAIGN, status: 'ACTIVE' })
        .mockResolvedValueOnce({ ...BASE_CAMPAIGN, approvalMode: 'MANUAL' });
      prisma.campaign.updateMany.mockResolvedValue({ count: 1 });

      await service.update('user-1', 'camp-1', { approvalMode: 'MANUAL' });

      expect(campaignQueue.removeRepeatable).toHaveBeenCalledWith('camp-1');
      expect(campaignQueue.upsertRepeatable).not.toHaveBeenCalled();
    });

    it('não mexe no scheduler ao editar uma campanha que não está ACTIVE', async () => {
      prisma.campaign.findFirst
        .mockResolvedValueOnce({ ...BASE_CAMPAIGN, status: 'PAUSED' })
        .mockResolvedValueOnce({ ...BASE_CAMPAIGN, status: 'PAUSED' });
      prisma.campaign.updateMany.mockResolvedValue({ count: 1 });

      await service.update('user-1', 'camp-1', { intervalMinutes: 30 });

      expect(campaignQueue.upsertRepeatable).not.toHaveBeenCalled();
      expect(campaignQueue.removeRepeatable).not.toHaveBeenCalled();
    });
  });

  // Um mock devolve o que o teste mandar; o que se prova aqui é o que o serviço PEDE ao banco. O efeito na
  // resposta (link de B some, credential não sai) é provado em modules/response-leaks.spec.ts, com um banco
  // simulado que respeita `select` e `where`.
  describe('respostas de campanha: consulta sem credencial nem dado de terceiros', () => {
    interface DetailInclude {
      connection: unknown;
      products: { select: { product: { select: Record<string, unknown> } } };
    }

    const expectSafeInclude = (include: DetailInclude, userId: string) => {
      // Conexão: `select` explícito (nunca `connection: true`, que traria a credencial cifrada).
      expect(include.connection).toEqual({
        select: { id: true, platform: true, label: true, isActive: true },
      });

      // Produto: lista explícita de campos (sem suggestedByUserId) e só os links do solicitante.
      const productSelect = include.products.select.product.select;
      expect(Object.keys(productSelect).sort()).toEqual([
        'affiliateLinks',
        'categoryId',
        'description',
        'id',
        'imageUrl',
        'name',
        'originalPrice',
        'price',
        'status',
      ]);
      expect(productSelect.affiliateLinks).toEqual({
        where: { userId },
        select: { id: true, marketplace: true, generatedUrl: true },
      });
      expect(JSON.stringify(include)).not.toMatch(/"credential"|"suggestedByUserId"|"input"/);
    };

    it('create: devolve a campanha criada com o detalhe seguro', async () => {
      prisma.contentTemplate.findFirst.mockResolvedValue({ id: 'tpl-1' });
      prisma.socialConnection.findFirst.mockResolvedValue({ id: 'conn-1' });
      prisma.product.findMany.mockResolvedValue([{ id: 'prod-1' }]);
      prisma.campaign.create.mockResolvedValue(BASE_CAMPAIGN);

      await service.create('user-1', {
        name: 'x',
        templateId: 'tpl-1',
        connectionId: 'conn-1',
        intervalMinutes: 60,
        productIds: ['prod-1'],
      });

      expectSafeInclude(prisma.campaign.create.mock.calls[0][0].include, 'user-1');
    });

    it('findAll: lista só as campanhas do usuário com o detalhe seguro', async () => {
      prisma.campaign.findMany.mockResolvedValue([BASE_CAMPAIGN]);

      await service.findAll('user-1');

      const args = prisma.campaign.findMany.mock.calls[0][0];
      expect(args.where).toEqual({ userId: 'user-1' });
      expectSafeInclude(args.include, 'user-1');
    });

    it('findOne: escopa por { id, userId } e usa o detalhe seguro', async () => {
      prisma.campaign.findFirst.mockResolvedValue(BASE_CAMPAIGN);

      await service.findOne('user-1', 'camp-1');

      const args = prisma.campaign.findFirst.mock.calls[0][0];
      expect(args.where).toEqual({ id: 'camp-1', userId: 'user-1' });
      expectSafeInclude(args.include, 'user-1');
    });

    it('update: a leitura antes e a resposta depois da escrita usam o detalhe seguro', async () => {
      prisma.campaign.findFirst.mockResolvedValue({ ...BASE_CAMPAIGN, status: 'PAUSED' });
      prisma.campaign.updateMany.mockResolvedValue({ count: 1 });

      await service.update('user-1', 'camp-1', { intervalMinutes: 30 });

      expect(prisma.campaign.findFirst).toHaveBeenCalledTimes(2);
      for (const [args] of prisma.campaign.findFirst.mock.calls) {
        expect(args.where).toEqual({ id: 'camp-1', userId: 'user-1' });
        expectSafeInclude(args.include, 'user-1');
      }
    });
  });

  describe('activate (assertRunnable)', () => {
    it('rejeita quando o usuário está inativo', async () => {
      prisma.campaign.findFirst.mockResolvedValue(BASE_CAMPAIGN);
      planAccess.assertUserActive.mockRejectedValue(new ForbiddenException('Usuário inativo'));

      await expect(service.activate('user-1', 'camp-1')).rejects.toThrow(ForbiddenException);
    });

    it('rejeita quando o plano não tem acesso à API/automações', async () => {
      prisma.campaign.findFirst.mockResolvedValue(BASE_CAMPAIGN);
      planAccess.hasAutomationAccess.mockResolvedValue(false);

      await expect(service.activate('user-1', 'camp-1')).rejects.toThrow(ForbiddenException);
    });

    it('rejeita quando o canal da campanha está desativado', async () => {
      prisma.campaign.findFirst.mockResolvedValue({
        ...BASE_CAMPAIGN,
        connection: { ...BASE_CAMPAIGN.connection, isActive: false },
      });
      planAccess.hasAutomationAccess.mockResolvedValue(true);

      await expect(service.activate('user-1', 'camp-1')).rejects.toThrow(ForbiddenException);
    });

    it('rejeita quando nenhum produto da campanha está aprovado', async () => {
      prisma.campaign.findFirst.mockResolvedValue({
        ...BASE_CAMPAIGN,
        products: [{ product: { ...BASE_CAMPAIGN.products[0].product, status: 'PENDING' } }],
      });
      planAccess.hasAutomationAccess.mockResolvedValue(true);

      await expect(service.activate('user-1', 'camp-1')).rejects.toThrow(ForbiddenException);
    });

    it('rejeita quando o limite mensal de publicações do plano foi atingido', async () => {
      prisma.campaign.findFirst.mockResolvedValue(BASE_CAMPAIGN);
      planAccess.hasAutomationAccess.mockResolvedValue(true);
      planAccess.assertCanPublish.mockRejectedValue(
        new ForbiddenException('Limite de 500 publicações por mês do seu plano atingido'),
      );

      await expect(service.activate('user-1', 'camp-1')).rejects.toThrow(ForbiddenException);
    });

    describe('teto de bots ativos na reativação (BR-CAMP-025)', () => {
      const bot = { ...BASE_CAMPAIGN, status: 'PAUSED', botTemplateId: 'bot-1' };

      beforeEach(() => {
        planAccess.hasAutomationAccess.mockResolvedValue(true);
        // A escrita condicional a ACTIVE/DRAFT não acha a campanha pausada: ela não ocupa vaga.
        prisma.campaign.updateMany.mockImplementation((args: { where: { status?: unknown } }) =>
          Promise.resolve({ count: args.where.status ? 0 : 1 }),
        );
      });

      it('bot pausado sem vaga: 403, continua pausado e não é agendado', async () => {
        prisma.campaign.findFirst.mockResolvedValue(bot);
        planAccess.assertCanActivateBot.mockRejectedValue(new ForbiddenException('Limite'));

        await expect(service.activate('user-1', 'camp-1')).rejects.toThrow('Limite');

        expect(planAccess.assertCanActivateBot).toHaveBeenCalledWith('user-1', prisma, undefined);
        expect(prisma.campaign.updateMany).not.toHaveBeenCalledWith({
          where: { id: 'camp-1', userId: 'user-1' },
          data: { status: 'ACTIVE' },
        });
        expect(campaignQueue.upsertRepeatable).not.toHaveBeenCalled();
      });

      it('rascunho sem vaga entre os ACTIVE (ex.: depois de downgrade): 403 e não é agendado', async () => {
        prisma.campaign.findFirst.mockResolvedValue({ ...bot, status: 'DRAFT' });
        prisma.campaign.updateMany.mockImplementation(
          (args: { where: { status?: string | { in: string[] } } }) => {
            const { status } = args.where;
            const matches =
              !status || (typeof status === 'string' ? [status] : status.in).includes('DRAFT');
            return Promise.resolve({ count: matches ? 1 : 0 });
          },
        );
        planAccess.assertCanActivateBot.mockRejectedValue(new ForbiddenException('Limite'));

        await expect(service.activate('user-1', 'camp-1')).rejects.toThrow('Limite');

        expect(planAccess.assertCanActivateBot).toHaveBeenCalledWith('user-1', prisma, ['ACTIVE']);
        expect(prisma.campaign.updateMany).not.toHaveBeenCalledWith({
          where: { id: 'camp-1', userId: 'user-1' },
          data: { status: 'ACTIVE' },
        });
        expect(campaignQueue.upsertRepeatable).not.toHaveBeenCalled();
      });

      it('bot já ACTIVE não é cobrado de novo, mesmo acima do teto', async () => {
        prisma.campaign.findFirst.mockResolvedValue({ ...bot, status: 'ACTIVE' });
        prisma.campaign.updateMany.mockResolvedValue({ count: 1 });

        await service.activate('user-1', 'camp-1');

        expect(planAccess.assertCanActivateBot).not.toHaveBeenCalled();
      });

      it('campanha comum pausada não gasta vaga de bot', async () => {
        prisma.campaign.findFirst.mockResolvedValue({ ...BASE_CAMPAIGN, status: 'PAUSED' });

        await service.activate('user-1', 'camp-1');

        expect(planAccess.assertCanActivateBot).not.toHaveBeenCalled();
      });
    });
  });

  describe('requestRunOnce (execução manual na fila)', () => {
    beforeEach(() => {
      planAccess.hasAutomationAccess.mockResolvedValue(true);
    });

    it('valida e enfileira sem publicar na requisição', async () => {
      prisma.campaign.findFirst.mockResolvedValue(BASE_CAMPAIGN);

      const result = await service.requestRunOnce('user-1', 'camp-1');

      expect(result).toEqual({ queued: true, jobId: 'manual-camp-1-uuid' });
      expect(campaignQueue.enqueueRunNow).toHaveBeenCalledWith('camp-1');
      expect(publisherRegistry.resolve).not.toHaveBeenCalled();
      expect(prisma.salesPost.create).not.toHaveBeenCalled();
    });

    it('campanha pausada devolve 403 na hora e não enfileira', async () => {
      prisma.campaign.findFirst.mockResolvedValue({ ...BASE_CAMPAIGN, status: 'PAUSED' });

      await expect(service.requestRunOnce('user-1', 'camp-1')).rejects.toThrow(ForbiddenException);
      expect(campaignQueue.enqueueRunNow).not.toHaveBeenCalled();
    });

    it('plano sem automação devolve 403 na hora e não enfileira', async () => {
      planAccess.hasAutomationAccess.mockResolvedValue(false);
      prisma.campaign.findFirst.mockResolvedValue(BASE_CAMPAIGN);

      await expect(service.requestRunOnce('user-1', 'camp-1')).rejects.toThrow(ForbiddenException);
      expect(campaignQueue.enqueueRunNow).not.toHaveBeenCalled();
    });

    describe('intervalo mínimo (#68)', () => {
      const intervalMs = BASE_CAMPAIGN.intervalMinutes * 60_000;

      beforeEach(() => {
        prisma.campaign.findFirst.mockResolvedValue(BASE_CAMPAIGN);
      });

      it('último post da campanha dentro do intervalo: 429 com nextAvailableAt e sem enfileirar', async () => {
        const createdAt = new Date(Date.now() - intervalMs / 2);
        prisma.salesPost.findFirst.mockResolvedValue({ createdAt });

        const error = await service.requestRunOnce('user-1', 'camp-1').catch((e) => e);

        expect(error.getStatus()).toBe(429);
        expect(error.getResponse()).toMatchObject({
          code: 'CADENCE_TOO_SOON',
          nextAvailableAt: new Date(createdAt.getTime() + intervalMs).toISOString(),
        });
        expect(prisma.salesPost.findFirst).toHaveBeenCalledWith(
          expect.objectContaining({ where: { campaignId: 'camp-1' } }),
        );
        expect(campaignQueue.enqueueRunNow).not.toHaveBeenCalled();
      });

      it('clique repetido antes de o worker criar o post: a trava do Redis devolve 429', async () => {
        prisma.salesPost.findFirst.mockResolvedValue(null);
        redis.claimOnce.mockResolvedValue(false);

        const error = await service.requestRunOnce('user-1', 'camp-1').catch((e) => e);

        expect(error.getStatus()).toBe(429);
        expect(redis.claimOnce).toHaveBeenCalledWith(
          'campaign:manual-run:camp-1',
          BASE_CAMPAIGN.intervalMinutes * 60,
        );
        expect(campaignQueue.enqueueRunNow).not.toHaveBeenCalled();
      });

      it('último post fora do intervalo: reserva a janela e enfileira', async () => {
        prisma.salesPost.findFirst.mockResolvedValue({
          createdAt: new Date(Date.now() - intervalMs - 1000),
        });

        await expect(service.requestRunOnce('user-1', 'camp-1')).resolves.toMatchObject({
          queued: true,
        });
        expect(redis.claimOnce).toHaveBeenCalled();
      });

      it('falha ao enfileirar libera a trava para o usuário tentar de novo', async () => {
        prisma.salesPost.findFirst.mockResolvedValue(null);
        campaignQueue.enqueueRunNow.mockRejectedValue(new Error('redis fora'));

        await expect(service.requestRunOnce('user-1', 'camp-1')).rejects.toThrow('redis fora');
        expect(redis.release).toHaveBeenCalledWith('campaign:manual-run:camp-1');
      });
    });
  });

  describe('runOnce (idempotência)', () => {
    beforeEach(() => {
      planAccess.hasAutomationAccess.mockResolvedValue(true);
      prisma.feedback.groupBy.mockResolvedValue([]);
      // Credencial buscada no ponto de publicar, escopada por dono: o detalhe da campanha não a traz.
      prisma.socialConnection.findFirst.mockResolvedValue({
        id: 'conn-1',
        platform: 'TELEGRAM',
        credential: 'enc',
      });
    });

    it('exige que a campanha esteja ACTIVE', async () => {
      prisma.campaign.findFirst.mockResolvedValue({ ...BASE_CAMPAIGN, status: 'PAUSED' });

      await expect(service.runOnce('user-1', 'camp-1')).rejects.toThrow(ForbiddenException);
    });

    it('recusa rodar quando o template não tem {link} (todo canal é canal de venda)', async () => {
      prisma.campaign.findFirst.mockResolvedValue({
        ...BASE_CAMPAIGN,
        template: { body: '{nome} sem link' },
      });

      await expect(service.runOnce('user-1', 'camp-1')).rejects.toThrow(/\{link\}/);
      expect(prisma.salesPost.create).not.toHaveBeenCalled();
    });

    it('num retry do mesmo job do BullMQ (P2002), devolve o post já criado em vez de publicar de novo', async () => {
      prisma.campaign.findFirst.mockResolvedValue(BASE_CAMPAIGN);
      const conflictError = Object.assign(new Error('conflict'), { code: 'P2002' });
      prisma.salesPost.create.mockRejectedValue(conflictError);
      prisma.salesPost.findFirst.mockResolvedValue({
        id: 'existing-post',
        message: 'já enviado',
        status: 'SENT',
      });

      const result = await service.runOnce('user-1', 'camp-1', 'bullmq-job-1');

      expect(result).toMatchObject({ deduped: true, salesPost: { id: 'existing-post' } });
      expect(publisherRegistry.resolve).not.toHaveBeenCalled();
    });

    describe('pausa automática (#69)', () => {
      const runWorker = () => service.runOnce('user-1', 'camp-1', 'job-1');

      it('bloqueio permanente num tick agendado pausa, remove o scheduler, audita e avisa o dono', async () => {
        prisma.campaign.findFirst.mockResolvedValue({
          ...BASE_CAMPAIGN,
          connection: { ...BASE_CAMPAIGN.connection, isActive: false },
        });
        prisma.campaign.updateMany.mockResolvedValue({ count: 1 });

        const result = await runWorker();

        expect(result).toEqual({ outcome: 'PAUSED', reason: 'BLOCKED' });
        expect(prisma.campaign.updateMany).toHaveBeenCalledWith({
          where: { id: 'camp-1', userId: 'user-1', status: 'ACTIVE' },
          data: { status: 'PAUSED' },
        });
        expect(campaignQueue.removeRepeatable).toHaveBeenCalledWith('camp-1');
        expect(prisma.auditLog.create).toHaveBeenCalledWith({
          data: expect.objectContaining({ action: 'CAMPAIGN_AUTO_PAUSED', entityId: 'camp-1' }),
        });
        expect(prisma.notification.create).toHaveBeenCalledWith({
          data: expect.objectContaining({ userId: 'user-1', type: 'CAMPAIGN_AUTO_PAUSED' }),
        });
        expect(prisma.salesPost.create).not.toHaveBeenCalled();
      });

      it('assinatura caída (plano sem automação) também pausa', async () => {
        prisma.campaign.findFirst.mockResolvedValue(BASE_CAMPAIGN);
        planAccess.hasAutomationAccess.mockResolvedValue(false);
        prisma.campaign.updateMany.mockResolvedValue({ count: 1 });

        await expect(runWorker()).resolves.toMatchObject({ outcome: 'PAUSED' });
        expect(campaignQueue.removeRepeatable).toHaveBeenCalledWith('camp-1');
      });

      it('pausa concorrente já feita: remove o scheduler mas não duplica auditoria nem aviso', async () => {
        prisma.campaign.findFirst.mockResolvedValue({
          ...BASE_CAMPAIGN,
          connection: { ...BASE_CAMPAIGN.connection, isActive: false },
        });
        prisma.campaign.updateMany.mockResolvedValue({ count: 0 });

        await runWorker();

        expect(campaignQueue.removeRepeatable).toHaveBeenCalledWith('camp-1');
        expect(prisma.auditLog.create).not.toHaveBeenCalled();
        expect(prisma.notification.create).not.toHaveBeenCalled();
      });

      it('execução manual (sem jobId) continua recusando com 403 e não pausa', async () => {
        prisma.campaign.findFirst.mockResolvedValue({
          ...BASE_CAMPAIGN,
          connection: { ...BASE_CAMPAIGN.connection, isActive: false },
        });

        await expect(service.runOnce('user-1', 'camp-1')).rejects.toThrow(ForbiddenException);
        expect(prisma.campaign.updateMany).not.toHaveBeenCalled();
      });

      it('tick de campanha já PAUSED termina como SKIPPED, sem falhar nem retentar', async () => {
        prisma.campaign.findFirst.mockResolvedValue({ ...BASE_CAMPAIGN, status: 'PAUSED' });

        await expect(runWorker()).resolves.toEqual({
          outcome: 'SKIPPED',
          reason: 'CAMPAIGN_NOT_ACTIVE',
        });
        expect(prisma.campaign.updateMany).not.toHaveBeenCalled();
      });

      describe('falhas seguidas de publicação', () => {
        beforeEach(() => {
          prisma.campaign.findFirst.mockResolvedValue({
            ...BASE_CAMPAIGN,
            approvalMode: 'AUTOMATIC',
          });
          prisma.salesPost.create.mockResolvedValue({
            id: 'post-1',
            message: 'Produto',
            status: 'SCHEDULED',
          });
          publisherRegistry.resolve.mockReturnValue({
            publish: jest.fn().mockResolvedValue({ success: false, errorMessage: 'x' }),
          });
          prisma.$transaction
            .mockImplementationOnce((cb: (tx: unknown) => unknown) => cb(prisma))
            .mockResolvedValue([{ id: 'post-1', status: 'FAILED' }]);
          prisma.campaign.updateMany.mockResolvedValue({ count: 1 });
        });

        it('a 3ª falha seguida pausa a campanha', async () => {
          prisma.salesPost.findMany.mockResolvedValue([
            { status: 'FAILED', targets: [{ status: 'FAILED' }] },
            { status: 'FAILED', targets: [{ status: 'FAILED' }] },
            { status: 'FAILED', targets: [{ status: 'FAILED' }] },
          ]);

          await runWorker();

          expect(prisma.campaign.updateMany).toHaveBeenCalled();
          expect(campaignQueue.removeRepeatable).toHaveBeenCalledWith('camp-1');
          expect(prisma.auditLog.create).toHaveBeenCalledWith({
            data: expect.objectContaining({ action: 'CAMPAIGN_AUTO_PAUSED' }),
          });
        });

        it('com um envio bem-sucedido entre as falhas, não pausa', async () => {
          prisma.salesPost.findMany.mockResolvedValue([
            { status: 'FAILED', targets: [{ status: 'FAILED' }] },
            { status: 'SENT', targets: [{ status: 'SENT' }] },
            { status: 'FAILED', targets: [{ status: 'FAILED' }] },
          ]);

          await runWorker();

          expect(prisma.campaign.updateMany).not.toHaveBeenCalled();
          expect(campaignQueue.removeRepeatable).not.toHaveBeenCalled();
        });

        it('menos de 3 posts no histórico não pausa', async () => {
          prisma.salesPost.findMany.mockResolvedValue([
            { status: 'FAILED', targets: [{ status: 'FAILED' }] },
            { status: 'FAILED', targets: [{ status: 'FAILED' }] },
          ]);

          await runWorker();

          expect(prisma.campaign.updateMany).not.toHaveBeenCalled();
        });

        it('falha numa execução manual (sem jobId) não pausa', async () => {
          prisma.salesPost.findMany.mockResolvedValue([
            { status: 'FAILED', targets: [{ status: 'FAILED' }] },
            { status: 'FAILED', targets: [{ status: 'FAILED' }] },
            { status: 'FAILED', targets: [{ status: 'FAILED' }] },
          ]);

          await service.runOnce('user-1', 'camp-1');

          expect(prisma.campaign.updateMany).not.toHaveBeenCalled();
        });
      });
    });

    describe('cota atômica (#63)', () => {
      const automatic = { ...BASE_CAMPAIGN, approvalMode: 'AUTOMATIC' };
      const order = (mock: jest.Mock) => mock.mock.invocationCallOrder[0];

      it('publicação: trava → cota com o cliente da transação → criação do post, cobrada uma vez só', async () => {
        prisma.campaign.findFirst.mockResolvedValue(automatic);
        prisma.salesPost.create.mockRejectedValue(new Error('parar depois do create'));

        await expect(service.runOnce('user-1', 'camp-1', 'job-1')).rejects.toThrow('parar');

        expect(planAccess.assertCanPublish).toHaveBeenCalledTimes(1);
        expect(planAccess.assertCanPublish).toHaveBeenCalledWith('user-1', prisma);
        expect(order(prisma.$executeRaw)).toBeLessThan(order(planAccess.assertCanPublish));
        expect(order(planAccess.assertCanPublish)).toBeLessThan(order(prisma.salesPost.create));
      });

      it('sem cota: nenhum post criado e nada publicado', async () => {
        prisma.campaign.findFirst.mockResolvedValue(automatic);
        prisma.salesPost.findFirst.mockResolvedValue(null);
        planAccess.assertCanPublish.mockRejectedValue(new ForbiddenException('limite'));

        await expect(service.runOnce('user-1', 'camp-1', 'job-1')).rejects.toThrow(
          ForbiddenException,
        );

        expect(prisma.salesPost.create).not.toHaveBeenCalled();
        expect(publisherRegistry.resolve).not.toHaveBeenCalled();
      });

      it('retry do mesmo job com o post já criado: não cobra a cota de novo e cai no dedupe', async () => {
        prisma.campaign.findFirst.mockResolvedValue(automatic);
        prisma.salesPost.count.mockResolvedValue(1);
        prisma.salesPost.findFirst.mockResolvedValue({
          id: 'existing-post',
          message: 'já enviado',
          status: 'SENT',
        });
        prisma.salesPost.create.mockRejectedValue(
          Object.assign(new Error('conflict'), { code: 'P2002' }),
        );
        planAccess.assertCanPublish.mockRejectedValue(new ForbiddenException('no limite'));

        const result = await service.runOnce('user-1', 'camp-1', 'job-1');

        expect(result).toMatchObject({ deduped: true });
        expect(planAccess.assertCanPublish).not.toHaveBeenCalled();
      });

      it('SEMI_AUTOMATIC gera rascunho sem cobrar cota nem tomar a trava', async () => {
        prisma.campaign.findFirst.mockResolvedValue(BASE_CAMPAIGN);
        prisma.salesPost.create.mockResolvedValue({ id: 'p', message: '', status: 'DRAFT' });

        await service.runOnce('user-1', 'camp-1');

        expect(planAccess.assertCanPublish).not.toHaveBeenCalled();
        expect(prisma.$executeRaw).not.toHaveBeenCalled();
      });
    });

    // #72: o texto vai cru ao publisher. O escape de HTML existe só no Telegram e acontece no próprio publisher;
    // se o runOnce escapasse, "AT&T" apareceria como "AT&amp;T" no Discord e nos demais canais.
    it("a mensagem do rascunho leva o nome cru do produto (AT&T Men's), sem entidades HTML", async () => {
      prisma.campaign.findFirst.mockResolvedValue({
        ...BASE_CAMPAIGN,
        template: { body: '{nome}\n{link}' },
        products: [{ product: { ...BASE_CAMPAIGN.products[0].product, name: "AT&T Men's" } }],
      });
      prisma.salesPost.create.mockResolvedValue({ id: 'p', message: '', status: 'DRAFT' });

      await service.runOnce('user-1', 'camp-1');

      const message = prisma.salesPost.create.mock.calls[0][0].data.message as string;
      // O aviso de afiliado entra no rascunho (BR-PUB-010/011); o que este teste guarda é o nome cru.
      expect(message).toContain("AT&T Men's\nhttps://loja.example/aff/l1");
      expect(message).not.toContain('&amp;');
      expect(message).not.toContain('&#39;');
    });

    describe('seleção elegível (#125)', () => {
      const ownLink = (id: string) => ({
        id,
        userId: 'user-1',
        marketplace: 'AMAZON',
        generatedUrl: 'https://loja.example/aff/l1',
        couponId: null,
      });
      // O desconto decide o score: p1 (50%) > p2 (30%) > p3 (10%).
      const offer = (id: string, price: number, links = [ownLink(`l-${id}`)]) => ({
        product: {
          ...BASE_CAMPAIGN.products[0].product,
          id,
          name: id,
          price,
          originalPrice: 100,
          affiliateLinks: links,
        },
      });
      const campaignWith = (...products: ReturnType<typeof offer>[]) => ({
        ...BASE_CAMPAIGN,
        products,
      });
      // Post da campanha dentro da janela, como a consulta da janela devolve.
      const recentPost = (productId: string) => ({ affiliateLink: { productId } });

      beforeEach(() => {
        prisma.salesPost.create.mockResolvedValue({ id: 'p', message: '', status: 'DRAFT' });
      });

      it('três elegíveis: execuções seguidas publicam produtos diferentes, do maior score ao menor', async () => {
        prisma.campaign.findFirst.mockResolvedValue(
          campaignWith(offer('p3', 90), offer('p1', 50), offer('p2', 70)),
        );
        const published: string[] = [];
        for (let run = 0; run < 3; run++) {
          prisma.salesPost.findMany.mockResolvedValueOnce(published.map(recentPost));
          published.push(posted(await service.runOnce('user-1', 'camp-1')).product.id);
        }

        expect(published).toEqual(['p1', 'p2', 'p3']);
      });

      it('todos dentro da janela: SKIPPED com ALL_RECENTLY_POSTED, sem post, publisher nem cota', async () => {
        prisma.campaign.findFirst.mockResolvedValue({
          ...campaignWith(offer('p1', 50), offer('p2', 70)),
          approvalMode: 'AUTOMATIC',
        });
        prisma.salesPost.findMany.mockResolvedValue([recentPost('p1'), recentPost('p2')]);

        await expect(service.runOnce('user-1', 'camp-1')).resolves.toEqual({
          outcome: 'SKIPPED',
          reason: 'ALL_RECENTLY_POSTED',
        });
        expect(prisma.salesPost.create).not.toHaveBeenCalled();
        expect(publisherRegistry.resolve).not.toHaveBeenCalled();
        expect(prisma.socialConnection.findFirst).not.toHaveBeenCalled();
      });

      it('a janela é consultada pelo dono e pela campanha, ignora FAILED e o post do próprio job', async () => {
        prisma.campaign.findFirst.mockResolvedValue({
          ...campaignWith(offer('p1', 50)),
          repeatCooldownHours: 6,
        });
        const before = Date.now();

        await service.runOnce('user-1', 'camp-1', 'job-7');

        const { where } = prisma.salesPost.findMany.mock.calls[0][0];
        expect(where).toMatchObject({
          campaignId: 'camp-1',
          userId: 'user-1',
          status: { not: 'FAILED' },
          affiliateLink: { productId: { in: ['p1'] } },
          OR: [{ jobId: null }, { jobId: { not: 'job-7' } }],
        });
        const sixHoursMs = 6 * 3_600_000;
        expect(before - where.createdAt.gte.getTime()).toBeGreaterThanOrEqual(sixHoursMs - 1000);
        expect(before - where.createdAt.gte.getTime()).toBeLessThanOrEqual(sixHoursMs + 1000);
      });

      it('produto de maior score sem link do dono: publica o próximo, com o link dele', async () => {
        prisma.campaign.findFirst.mockResolvedValue(
          campaignWith(offer('p1', 50, []), offer('p2', 70)),
        );

        const result = posted(await service.runOnce('user-1', 'camp-1'));

        expect(result.product.id).toBe('p2');
        expect(prisma.salesPost.create.mock.calls[0][0].data.affiliateLinkId).toBe('l-p2');
        expect(prisma.salesPost.create.mock.calls[0][0].data.message).toContain(
          'https://loja.example/aff/l1',
        );
      });

      it('link de outro usuário não conta: produto sem link do dono dá NO_LINK', async () => {
        prisma.campaign.findFirst.mockResolvedValue(
          campaignWith(offer('p1', 50, [{ ...ownLink('l-x'), userId: 'user-2' }])),
        );

        await expect(service.runOnce('user-1', 'camp-1')).resolves.toEqual({
          outcome: 'SKIPPED',
          reason: 'NO_LINK',
        });
        expect(prisma.salesPost.create).not.toHaveBeenCalled();
      });

      it('filtros sem nenhum produto: SKIPPED com NO_PRODUCT_MATCH, em vez de erro', async () => {
        prisma.campaign.findFirst.mockResolvedValue({
          ...campaignWith(offer('p1', 50)),
          minPrice: 1000,
        });

        await expect(service.runOnce('user-1', 'camp-1')).resolves.toEqual({
          outcome: 'SKIPPED',
          reason: 'NO_PRODUCT_MATCH',
        });
        expect(prisma.salesPost.create).not.toHaveBeenCalled();
      });

      it('nota mínima sem nenhum produto: também NO_PRODUCT_MATCH', async () => {
        prisma.campaign.findFirst.mockResolvedValue({
          ...campaignWith(offer('p1', 50)),
          minRating: 4,
        });

        await expect(service.runOnce('user-1', 'camp-1')).resolves.toEqual({
          outcome: 'SKIPPED',
          reason: 'NO_PRODUCT_MATCH',
        });
      });

      it('retry do mesmo job com o post já criado: retoma o post em vez de pular', async () => {
        prisma.campaign.findFirst.mockResolvedValue({
          ...campaignWith(offer('p1', 50)),
          approvalMode: 'AUTOMATIC',
        });
        // A consulta exclui o post do próprio job, então a janela vem vazia.
        prisma.salesPost.findMany.mockResolvedValue([]);
        prisma.salesPost.create.mockRejectedValue(
          Object.assign(new Error('conflict'), { code: 'P2002' }),
        );
        prisma.salesPost.findFirst.mockResolvedValue({ id: 'old', message: 'm', status: 'SENT' });

        const result = await service.runOnce('user-1', 'camp-1', 'job-7');

        expect(result).toMatchObject({
          outcome: 'POSTED',
          deduped: true,
          salesPost: { id: 'old' },
        });
      });
    });

    describe('cupom no envio', () => {
      const withCouponLink = () => ({
        ...BASE_CAMPAIGN,
        template: { body: '{nome} {link} {cupom}' },
        products: [
          {
            product: {
              ...BASE_CAMPAIGN.products[0].product,
              affiliateLinks: [
                {
                  id: 'l1',
                  userId: 'user-1',
                  marketplace: 'AMAZON',
                  generatedUrl: 'https://loja.example/aff/l1',
                  couponId: 'c1',
                },
              ],
            },
          },
        ],
      });

      it('cupom valido entra no texto com o aviso de link de afiliado', async () => {
        prisma.campaign.findFirst.mockResolvedValue(withCouponLink());
        prisma.coupon.findMany.mockResolvedValue([
          {
            id: 'c1',
            code: 'OFF10',
            kind: 'PERCENT',
            value: 10,
            expiresAt: new Date('2027-01-01T00:00:00Z'),
          },
        ]);
        prisma.salesPost.create.mockResolvedValue({ id: 'p', message: '', status: 'DRAFT' });

        await service.runOnce('user-1', 'camp-1');

        const message = prisma.salesPost.create.mock.calls[0][0].data.message as string;
        expect(message).toContain('OFF10');
        expect(message).toContain('link de afiliado');
        expect(prisma.coupon.findMany.mock.calls[0][0].where).toMatchObject({
          id: { in: ['c1'] },
          status: 'ACTIVE',
          startsAt: { lte: expect.any(Date) },
          expiresAt: { gt: expect.any(Date) },
        });
      });

      it('template com variaveis de cupom e cupom expirado/pausado/removido: pula a oferta, sem SalesPost', async () => {
        prisma.campaign.findFirst.mockResolvedValue(withCouponLink());
        prisma.coupon.findMany.mockResolvedValue([]);

        await expect(service.runOnce('user-1', 'camp-1')).resolves.toEqual({
          outcome: 'SKIPPED',
          reason: 'NO_VALID_COUPON',
        });
        expect(prisma.salesPost.create).not.toHaveBeenCalled();
      });

      it('pula a oferta sem cupom e segue para a proxima com cupom valido', async () => {
        const c = withCouponLink();
        const semCupom = {
          product: { ...c.products[0].product, id: 'prod-2', affiliateLinks: [] },
        };
        prisma.campaign.findFirst.mockResolvedValue({ ...c, products: [semCupom, ...c.products] });
        prisma.coupon.findMany.mockResolvedValue([
          {
            id: 'c1',
            code: 'OFF10',
            kind: 'PERCENT',
            value: 10,
            expiresAt: new Date('2027-01-01'),
          },
        ]);
        prisma.salesPost.create.mockResolvedValue({ id: 'p', message: '', status: 'DRAFT' });

        const r = await service.runOnce('user-1', 'camp-1');
        expect(posted(r).product.id).toBe('prod-1');
      });

      it.each(['{cupom}', '{validade}'])(
        'template com %s e cupom expirado: pula a oferta, sem SalesPost',
        async (variable) => {
          prisma.campaign.findFirst.mockResolvedValue({
            ...withCouponLink(),
            template: { body: `{nome} {link} ${variable}` },
          });
          prisma.coupon.findMany.mockResolvedValue([]);

          await expect(service.runOnce('user-1', 'camp-1')).resolves.toEqual({
            outcome: 'SKIPPED',
            reason: 'NO_VALID_COUPON',
          });
          expect(prisma.salesPost.create).not.toHaveBeenCalled();
        },
      );

      it.each([
        ['{cupom}', 'SKIPPED'],
        ['{validade}', 'PUBLISHED'],
      ])('oferta sem codigo com template %s', async (variable, expected) => {
        prisma.campaign.findFirst.mockResolvedValue({
          ...withCouponLink(),
          template: { body: `{nome} {link} ${variable}` },
        });
        prisma.coupon.findMany.mockResolvedValue([
          { id: 'c1', code: null, kind: 'OTHER', value: null, expiresAt: new Date('2027-01-01') },
        ]);
        prisma.salesPost.create.mockResolvedValue({ id: 'p', message: '', status: 'DRAFT' });

        const result = await service.runOnce('user-1', 'camp-1');
        expect(prisma.salesPost.create).toHaveBeenCalledTimes(expected === 'SKIPPED' ? 0 : 1);
        if (expected === 'SKIPPED') expect(result).toMatchObject({ reason: 'NO_VALID_COUPON' });
      });

      it('template sem variaveis de cupom segue enviando mesmo com cupom invalido (e leva o aviso: há link de afiliado)', async () => {
        prisma.campaign.findFirst.mockResolvedValue({
          ...withCouponLink(),
          template: { body: '{nome} {link}' },
        });
        prisma.coupon.findMany.mockResolvedValue([]);
        prisma.salesPost.create.mockResolvedValue({ id: 'p', message: '', status: 'DRAFT' });

        await service.runOnce('user-1', 'camp-1');
        const message = prisma.salesPost.create.mock.calls[0][0].data.message as string;
        // BR-PUB-010: o aviso vale para todo post com link de afiliado, com cupom ou sem.
        expect(message).toContain('(link de afiliado)');
      });
    });

    describe('texto final: assinatura do canal, aviso e limite (BR-PUB-010, BR-PUB-011)', () => {
      // Campanha com link de afiliado do usuário e sem cupom: o caso que antes saía sem aviso.
      const withUserLink = () => ({
        ...BASE_CAMPAIGN,
        template: { body: '{nome} {link}' },
        products: [
          {
            product: {
              ...BASE_CAMPAIGN.products[0].product,
              affiliateLinks: [
                {
                  id: 'l1',
                  userId: 'user-1',
                  marketplace: 'AMAZON',
                  generatedUrl: 'https://loja.example/aff/l1',
                  couponId: null,
                },
              ],
            },
          },
        ],
      });

      it('assinatura do canal e aviso entram no post gravado, depois do corpo', async () => {
        prisma.campaign.findFirst.mockResolvedValue(withUserLink());
        prisma.coupon.findMany.mockResolvedValue([]);
        prisma.salesPost.create.mockResolvedValue({ id: 'p', message: '', status: 'DRAFT' });
        signatures.resolveForTarget.mockResolvedValue('Siga @loja');

        await service.runOnce('user-1', 'camp-1');

        const message = prisma.salesPost.create.mock.calls[0][0].data.message as string;
        expect(message.endsWith('\n\n(link de afiliado)\n\nSiga @loja')).toBe(true);
        expect(signatures.resolveForTarget).toHaveBeenCalledWith('user-1', {
          connectionId: expect.any(String),
          platform: expect.any(String),
        });
      });

      it('assinatura que não cabe no limite do canal: não cria post nem alvo', async () => {
        prisma.campaign.findFirst.mockResolvedValue(withUserLink());
        prisma.coupon.findMany.mockResolvedValue([]);
        signatures.resolveForTarget.mockResolvedValue('assinatura enorme '.repeat(400));

        await expect(service.runOnce('user-1', 'camp-1')).rejects.toThrow(/não cabem no limite/);
        expect(prisma.salesPost.create).not.toHaveBeenCalled();
      });
    });

    it('modo SEMI_AUTOMATIC cria um rascunho e nunca chama o publisher', async () => {
      prisma.campaign.findFirst.mockResolvedValue({
        ...BASE_CAMPAIGN,
        approvalMode: 'SEMI_AUTOMATIC',
      });
      prisma.salesPost.create.mockResolvedValue({
        id: 'post-1',
        message: 'Produto',
        status: 'DRAFT',
      });

      const result = await service.runOnce('user-1', 'camp-1');

      expect(prisma.salesPost.create).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ status: 'DRAFT' }) }),
      );
      expect(publisherRegistry.resolve).not.toHaveBeenCalled();
      expect(posted(result).salesPost.status).toBe('DRAFT');
    });

    it('modo AUTOMATIC publica de fato e marca o resultado como SENT/FAILED', async () => {
      prisma.campaign.findFirst.mockResolvedValue({
        ...BASE_CAMPAIGN,
        approvalMode: 'AUTOMATIC',
      });
      prisma.salesPost.create.mockResolvedValue({
        id: 'post-1',
        message: 'Produto',
        status: 'SCHEDULED',
      });
      const publisher = { publish: jest.fn().mockResolvedValue({ success: true }) };
      publisherRegistry.resolve.mockReturnValue(publisher);
      prisma.$transaction
        .mockImplementationOnce((cb: (tx: unknown) => unknown) => cb(prisma))
        .mockResolvedValue([{ id: 'post-1', message: 'Produto', status: 'SENT' }]);

      const result = await service.runOnce('user-1', 'camp-1');

      expect(publisher.publish).toHaveBeenCalled();
      expect(posted(result).salesPost.status).toBe('SENT');
    });

    it('modo AUTOMATIC com destino assistido (#176): post e alvo ficam ASSISTED, nunca SENT, e sem sentAt', async () => {
      prisma.campaign.findFirst.mockResolvedValue({
        ...BASE_CAMPAIGN,
        approvalMode: 'AUTOMATIC',
      });
      prisma.salesPost.create.mockResolvedValue({
        id: 'post-1',
        message: 'Produto',
        status: 'SCHEDULED',
      });
      const publisher = {
        publish: jest.fn().mockResolvedValue({ success: true, assisted: true }),
      };
      publisherRegistry.resolve.mockReturnValue(publisher);
      prisma.$transaction
        .mockImplementationOnce((cb: (tx: unknown) => unknown) => cb(prisma))
        .mockResolvedValue([{ id: 'post-1', message: 'Produto', status: 'ASSISTED' }]);

      const result = await service.runOnce('user-1', 'camp-1');

      expect(prisma.salesPost.update).toHaveBeenCalledWith(
        expect.objectContaining({ data: { status: 'ASSISTED' } }),
      );
      expect(prisma.salesPostTarget.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ status: 'ASSISTED', sentAt: null }),
        }),
      );
      expect(posted(result).salesPost.status).toBe('ASSISTED');
    });

    it('modo AUTOMATIC marca o post como FAILED quando o disparo falha, sem reenviar automaticamente', async () => {
      prisma.campaign.findFirst.mockResolvedValue({
        ...BASE_CAMPAIGN,
        approvalMode: 'AUTOMATIC',
      });
      prisma.salesPost.create.mockResolvedValue({
        id: 'post-1',
        message: 'Produto',
        status: 'SCHEDULED',
      });
      const publisher = {
        publish: jest.fn().mockResolvedValue({ success: false, errorMessage: 'timeout' }),
      };
      publisherRegistry.resolve.mockReturnValue(publisher);
      prisma.$transaction
        .mockImplementationOnce((cb: (tx: unknown) => unknown) => cb(prisma))
        .mockResolvedValue([{ id: 'post-1', message: 'Produto', status: 'FAILED' }]);

      const result = await service.runOnce('user-1', 'camp-1');

      expect(publisher.publish).toHaveBeenCalledTimes(1);
      expect(prisma.salesPost.update).toHaveBeenCalledWith(
        expect.objectContaining({ data: { status: 'FAILED' } }),
      );
      expect(posted(result).salesPost.status).toBe('FAILED');
    });

    // D6 da change add-bot-templates (#578): limite de plano e anti-banimento adiam o envio, nunca derrubam a campanha.
    // Nenhum caminho do runOnce grava `Campaign.status`; só o post do envio recusado fica FAILED com o motivo.
    describe('limites não derrubam a campanha (D6, #578)', () => {
      const automatic = { ...BASE_CAMPAIGN, approvalMode: 'AUTOMATIC', botTemplateId: 'bot-1' };

      it('teto mensal: o job falha com 403, nada é publicado e a campanha não muda de status', async () => {
        prisma.campaign.findFirst.mockResolvedValue(automatic);
        planAccess.assertCanPublish.mockRejectedValue(new ForbiddenException('limite'));

        await expect(service.runOnce('user-1', 'camp-1', 'job-1')).rejects.toThrow(
          ForbiddenException,
        );

        expect(publisherRegistry.resolve).not.toHaveBeenCalled();
        expect(prisma.campaign.updateMany).not.toHaveBeenCalled();
      });

      it('silêncio noturno ou teto diário da Z-API (publisher recusa): só o post fica FAILED com o motivo', async () => {
        prisma.campaign.findFirst.mockResolvedValue(automatic);
        prisma.salesPost.create.mockResolvedValue({
          id: 'post-1',
          message: 'm',
          status: 'SCHEDULED',
        });
        const reason = 'Envio adiado: silêncio noturno';
        publisherRegistry.resolve.mockReturnValue({
          publish: jest.fn().mockResolvedValue({ success: false, errorMessage: reason }),
        });
        prisma.salesPostTarget.updateMany.mockReturnValue({ op: 'targets' });
        prisma.$transaction
          .mockImplementationOnce((cb: (tx: unknown) => unknown) => cb(prisma))
          .mockResolvedValue([{ id: 'post-1', message: 'm', status: 'FAILED' }]);

        await service.runOnce('user-1', 'camp-1', 'job-1');

        expect(prisma.salesPostTarget.update).toHaveBeenCalledWith(
          expect.objectContaining({ data: expect.objectContaining({ errorMessage: reason }) }),
        );
        expect(prisma.campaign.updateMany).not.toHaveBeenCalled();
      });
    });

    describe('retry do job (P2002)', () => {
      const AUTO = { ...BASE_CAMPAIGN, approvalMode: 'AUTOMATIC' };
      const conflictError = Object.assign(new Error('conflict'), { code: 'P2002' });
      const existing = (status: string) => ({
        id: 'existing-post',
        message: 'mensagem gravada',
        status,
      });

      beforeEach(() => {
        prisma.salesPost.create.mockRejectedValue(conflictError);
      });

      it('post SCHEDULED: busca por userId/campaignId/jobId e publica com a mensagem existente', async () => {
        prisma.campaign.findFirst.mockResolvedValue(AUTO);
        prisma.salesPost.findFirst.mockResolvedValue(existing('SCHEDULED'));
        prisma.salesPostTarget.findMany.mockResolvedValueOnce([
          { id: 'target-1', connectionId: 'conn-1', message: 'mensagem gravada' },
        ]);
        const publisher = { publish: jest.fn().mockResolvedValue({ success: true }) };
        publisherRegistry.resolve.mockReturnValue(publisher);
        prisma.$transaction
          .mockImplementationOnce((cb: (tx: unknown) => unknown) => cb(prisma))
          .mockResolvedValue([
            { id: 'existing-post', message: 'mensagem gravada', status: 'SENT' },
          ]);

        const result = await service.runOnce('user-1', 'camp-1', 'job-1');

        expect(prisma.salesPost.findFirst).toHaveBeenCalledWith(
          expect.objectContaining({
            where: { campaignId: 'camp-1', jobId: 'job-1', userId: 'user-1' },
          }),
        );
        expect(publisher.publish).toHaveBeenCalledTimes(1);
        expect(publisher.publish).toHaveBeenCalledWith(
          'decrypted',
          { message: 'mensagem gravada' },
          expect.objectContaining({ userId: 'user-1' }),
        );
        expect(prisma.salesPost.update).toHaveBeenCalledWith(
          expect.objectContaining({ where: { id: 'existing-post' }, data: { status: 'SENT' } }),
        );
        expect(posted(result).salesPost.status).toBe('SENT');
      });

      it('post SCHEDULED: fecha como FAILED quando o publisher falha', async () => {
        prisma.campaign.findFirst.mockResolvedValue(AUTO);
        prisma.salesPost.findFirst.mockResolvedValue(existing('SCHEDULED'));
        publisherRegistry.resolve.mockReturnValue({
          publish: jest.fn().mockResolvedValue({ success: false }),
        });
        prisma.$transaction
          .mockImplementationOnce((cb: (tx: unknown) => unknown) => cb(prisma))
          .mockResolvedValue([{ id: 'existing-post', status: 'FAILED' }]);

        const result = await service.runOnce('user-1', 'camp-1', 'job-1');

        expect(posted(result).salesPost.status).toBe('FAILED');
        expect(prisma.auditLog.create).toHaveBeenCalledWith({
          data: expect.objectContaining({ action: 'AUTOMATION_FAILED' }),
        });
      });

      it.each(['SENT', 'FAILED', 'DRAFT', 'CANCELED'])(
        'post %s: devolve deduped sem publicar',
        async (status) => {
          prisma.campaign.findFirst.mockResolvedValue(AUTO);
          prisma.salesPost.findFirst.mockResolvedValue(existing(status));

          const result = await service.runOnce('user-1', 'camp-1', 'job-1');

          expect(result).toMatchObject({ deduped: true, salesPost: { id: 'existing-post' } });
          expect(publisherRegistry.resolve).not.toHaveBeenCalled();
        },
      );

      it('SEMI_AUTOMATIC nunca publica, mesmo com o post SCHEDULED', async () => {
        prisma.campaign.findFirst.mockResolvedValue(BASE_CAMPAIGN);
        prisma.salesPost.findFirst.mockResolvedValue(existing('SCHEDULED'));

        const result = await service.runOnce('user-1', 'camp-1', 'job-1');

        expect(result).toMatchObject({ deduped: true });
        expect(publisherRegistry.resolve).not.toHaveBeenCalled();
      });

      it('post de outro usuário (nenhum post com esse userId): relança o erro e não publica', async () => {
        prisma.campaign.findFirst.mockResolvedValue(AUTO);
        prisma.salesPost.findFirst.mockResolvedValue(null);

        await expect(service.runOnce('user-1', 'camp-1', 'job-1')).rejects.toBe(conflictError);

        expect(publisherRegistry.resolve).not.toHaveBeenCalled();
      });
    });

    describe('credencial buscada no ponto de publicar', () => {
      const scheduledPost = { id: 'post-1', message: 'Produto', status: 'SCHEDULED' };

      beforeEach(() => {
        prisma.campaign.findFirst.mockResolvedValue({
          ...BASE_CAMPAIGN,
          approvalMode: 'AUTOMATIC',
        });
        prisma.salesPost.create.mockResolvedValue(scheduledPost);
        prisma.$transaction
          .mockImplementationOnce((cb: (tx: unknown) => unknown) => cb(prisma))
          .mockResolvedValue([{ ...scheduledPost, status: 'SENT' }]);
      });

      it('o publisher recebe a credencial decifrada da conexão buscada com { id, userId }', async () => {
        const publisher = { publish: jest.fn().mockResolvedValue({ success: true }) };
        publisherRegistry.resolve.mockReturnValue(publisher);

        await service.runOnce('user-1', 'camp-1');

        expect(prisma.socialConnection.findMany).toHaveBeenCalledWith({
          where: { id: { in: ['conn-1'] }, userId: 'user-1' },
          select: { id: true, platform: true, credential: true, viaPlatformBot: true },
        });
        expect(credentialCrypto.decrypt).toHaveBeenCalledWith('enc');
        expect(publisherRegistry.resolve).toHaveBeenCalledWith('TELEGRAM');
        // A Z-API recusa a publicação sem o contexto { userId, connectionId } (zapi.publisher.ts).
        expect(publisher.publish).toHaveBeenCalledWith(
          'decrypted',
          { message: expect.any(String) },
          { userId: 'user-1', connectionId: 'conn-1', viaPlatformBot: true },
        );
      });

      it('conexão que não é do usuário (a consulta não acha): 404 e o publisher não é chamado', async () => {
        prisma.socialConnection.findFirst.mockResolvedValue(null);

        await expect(service.runOnce('user-1', 'camp-1')).rejects.toThrow(NotFoundException);

        expect(prisma.socialConnection.findFirst).toHaveBeenCalledWith(
          expect.objectContaining({ where: { id: 'conn-1', userId: 'user-1' } }),
        );
        expect(publisherRegistry.resolve).not.toHaveBeenCalled();
        expect(credentialCrypto.decrypt).not.toHaveBeenCalled();
        // O 404 vem ANTES de gravar: nenhum post nem alvo fica preso em SCHEDULED consumindo a cota.
        expect(prisma.salesPost.create).not.toHaveBeenCalled();
      });

      it('o detalhe lido pelo runOnce não traz a credencial nem links de outros usuários', async () => {
        publisherRegistry.resolve.mockReturnValue({
          publish: jest.fn().mockResolvedValue({ success: true }),
        });

        await service.runOnce('user-1', 'camp-1');

        const { include } = prisma.campaign.findFirst.mock.calls[0][0];
        expect(include.connection).toEqual({
          select: { id: true, platform: true, label: true, isActive: true },
        });
        expect(include.products.select.product.select.affiliateLinks.where).toEqual({
          userId: 'user-1',
        });
        expect(JSON.stringify(include)).not.toContain('credential');
      });

      it('modo SEMI_AUTOMATIC nunca lê a credencial (só gera o rascunho)', async () => {
        prisma.campaign.findFirst.mockResolvedValue(BASE_CAMPAIGN);
        prisma.salesPost.create.mockResolvedValue({ ...scheduledPost, status: 'DRAFT' });

        await service.runOnce('user-1', 'camp-1');

        // Só a plataforma é lida (para o limite e a assinatura do canal): nenhuma consulta pede a credencial.
        for (const [arg] of prisma.socialConnection.findFirst.mock.calls) {
          expect(JSON.stringify(arg.select)).not.toContain('credential');
        }
        expect(credentialCrypto.decrypt).not.toHaveBeenCalled();
      });
    });

    it('plataforma fora do plano (downgrade): alvo FAILED e nada é publicado (#307)', async () => {
      prisma.campaign.findFirst.mockResolvedValue({ ...BASE_CAMPAIGN, approvalMode: 'AUTOMATIC' });
      prisma.salesPost.create.mockResolvedValue({
        id: 'post-1',
        message: 'Produto',
        status: 'SCHEDULED',
      });
      planAccess.getEnabledPlatforms.mockResolvedValue(new Set(['DISCORD']));
      const publisher = { publish: jest.fn().mockResolvedValue({ success: true }) };
      publisherRegistry.resolve.mockReturnValue(publisher);

      await service.runOnce('user-1', 'camp-1');

      expect(planAccess.getEnabledPlatforms).toHaveBeenCalledWith('user-1');
      expect(publisher.publish).not.toHaveBeenCalled();
      expect(prisma.salesPostTarget.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            status: 'FAILED',
            errorMessage: 'Plataforma não incluída no plano',
          }),
        }),
      );
    });

    it('decrypt que lança deixa post e alvo FAILED com auditoria AUTOMATION_FAILED', async () => {
      prisma.campaign.findFirst.mockResolvedValue({ ...BASE_CAMPAIGN, approvalMode: 'AUTOMATIC' });
      prisma.salesPost.create.mockResolvedValue({
        id: 'post-1',
        message: 'Produto',
        status: 'SCHEDULED',
      });
      publisherRegistry.resolve.mockReturnValue({ publish: jest.fn() });
      credentialCrypto.decrypt.mockImplementation(() => {
        throw new Error('chave inválida');
      });
      prisma.$transaction
        .mockImplementationOnce((cb: (tx: unknown) => unknown) => cb(prisma))
        .mockResolvedValue([{ id: 'post-1', status: 'FAILED' }]);

      const result = await service.runOnce('user-1', 'camp-1');

      expect(prisma.salesPost.update).toHaveBeenCalledWith(
        expect.objectContaining({ data: { status: 'FAILED' } }),
      );
      expect(prisma.salesPostTarget.update).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ status: 'FAILED' }) }),
      );
      expect(prisma.auditLog.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ action: 'AUTOMATION_FAILED' }),
      });
      expect(posted(result).salesPost.status).toBe('FAILED');
    });

    // Critério (#106): "Dois alvos (canais) do mesmo post geram URLs com
    // `t` diferentes" — a atribuição em si (validação do `t` e resolução de
    // platform) é testada em affiliate-links.service.spec.ts; aqui só a
    // geração do id de rastreio por target em runOnce.
    describe('dado um produto com link de afiliado já gerado pelo usuário', () => {
      const withExistingLink = () => ({
        ...BASE_CAMPAIGN,
        template: { body: '{nome} {link}' },
        products: [
          {
            product: {
              ...BASE_CAMPAIGN.products[0].product,
              affiliateLinks: [
                {
                  id: 'link-1',
                  userId: 'user-1',
                  marketplace: 'AMAZON',
                  generatedUrl: 'https://loja.example/aff/l1',
                  couponId: null,
                },
              ],
            },
          },
        ],
      });

      it('quando runOnce monta o post, a mensagem leva o link da própria API de afiliados', async () => {
        prisma.campaign.findFirst.mockResolvedValue(withExistingLink());
        prisma.salesPost.create.mockResolvedValue({ id: 'p1', message: '', status: 'DRAFT' });

        await service.runOnce('user-1', 'camp-1');

        const createArgs = prisma.salesPost.create.mock.calls[0][0];
        expect(createArgs.data.message).toContain('https://loja.example/aff/');
        expect(createArgs.data.message).not.toContain('/r/');
      });

      it('quando runOnce roda duas vezes pra mesma campanha/produto, gera ids de target diferentes', async () => {
        prisma.campaign.findFirst.mockResolvedValue(withExistingLink());
        prisma.salesPost.create
          .mockResolvedValueOnce({ id: 'p1', message: '', status: 'DRAFT' })
          .mockResolvedValueOnce({ id: 'p2', message: '', status: 'DRAFT' });

        await service.runOnce('user-1', 'camp-1');
        await service.runOnce('user-1', 'camp-1');

        const firstTargetId = prisma.salesPost.create.mock.calls[0][0].data.targets.create[0].id;
        const secondTargetId = prisma.salesPost.create.mock.calls[1][0].data.targets.create[0].id;

        expect(firstTargetId).not.toBe(secondTargetId);
      });
    });

    it('publish que lança também fecha o post como FAILED', async () => {
      prisma.campaign.findFirst.mockResolvedValue({ ...BASE_CAMPAIGN, approvalMode: 'AUTOMATIC' });
      prisma.salesPost.create.mockResolvedValue({
        id: 'post-1',
        message: 'Produto',
        status: 'SCHEDULED',
      });
      publisherRegistry.resolve.mockReturnValue({
        publish: jest.fn().mockRejectedValue(new Error('boom')),
      });
      prisma.$transaction
        .mockImplementationOnce((cb: (tx: unknown) => unknown) => cb(prisma))
        .mockResolvedValue([{ id: 'post-1', status: 'FAILED' }]);

      const result = await service.runOnce('user-1', 'camp-1');

      expect(posted(result).salesPost.status).toBe('FAILED');
    });
  });

  // #478: campanha em vários canais, com ritmo por canal.
  describe('vários canais (#478)', () => {
    const channel = (id: string, isActive = true) => ({
      connection: { id, platform: 'TELEGRAM', label: id, isActive },
    });
    const MULTI = {
      ...BASE_CAMPAIGN,
      approvalMode: 'AUTOMATIC',
      channels: [channel('conn-1'), channel('conn-2'), channel('conn-3')],
    };
    const createdPost = { id: 'post-1', message: 'Produto', status: 'SCHEDULED' };

    beforeEach(() => {
      prisma.socialConnection.findFirst.mockResolvedValue({ platform: 'TELEGRAM' });
      prisma.salesPost.create.mockResolvedValue(createdPost);
      planAccess.hasAutomationAccess.mockResolvedValue(true);
      prisma.feedback.groupBy.mockResolvedValue([]);
    });

    describe('create', () => {
      beforeEach(() => {
        prisma.contentTemplate.findFirst.mockResolvedValue({ id: 'tpl-1' });
        prisma.product.findMany.mockResolvedValue([{ id: 'prod-1' }]);
        prisma.campaign.create.mockResolvedValue(BASE_CAMPAIGN);
      });
      const base = { name: 'x', templateId: 'tpl-1', intervalMinutes: 60, productIds: ['prod-1'] };

      it('aceita N conexões e grava uma linha por canal, com o primeiro como principal', async () => {
        await service.create('user-1', { ...base, connectionIds: ['c-1', 'c-2', 'c-3'] });

        const data = prisma.campaign.create.mock.calls[0][0].data;
        expect(data.connectionId).toBe('c-1');
        expect(data.channels.create).toEqual([
          { connectionId: 'c-1' },
          { connectionId: 'c-2' },
          { connectionId: 'c-3' },
        ]);
        expect(prisma.socialConnection.findMany).toHaveBeenCalledWith(
          expect.objectContaining({
            where: { id: { in: ['c-1', 'c-2', 'c-3'] }, userId: 'user-1' },
          }),
        );
      });

      it('aceita uma lista de canais do próprio usuário (escopo por userId)', async () => {
        prisma.channelList.findFirst.mockResolvedValue({
          items: [{ socialConnectionId: 'c-1' }, { socialConnectionId: 'c-2' }],
        });

        await service.create('user-1', { ...base, channelListId: 'list-1' });

        expect(prisma.channelList.findFirst).toHaveBeenCalledWith(
          expect.objectContaining({ where: { id: 'list-1', userId: 'user-1' } }),
        );
        expect(prisma.campaign.create.mock.calls[0][0].data.channels.create).toHaveLength(2);
      });

      it('lista de outro usuário: 404', async () => {
        prisma.channelList.findFirst.mockResolvedValue(null);

        await expect(
          service.create('user-1', { ...base, channelListId: 'list-x' }),
        ).rejects.toThrow(NotFoundException);
        expect(prisma.campaign.create).not.toHaveBeenCalled();
      });

      it('conexão de outro usuário na lista: 404 e nada é criado', async () => {
        prisma.socialConnection.findMany.mockResolvedValue([{ id: 'c-1' }]);

        await expect(
          service.create('user-1', { ...base, connectionIds: ['c-1', 'c-alheio'] }),
        ).rejects.toThrow(NotFoundException);
        expect(prisma.campaign.create).not.toHaveBeenCalled();
      });

      it('sem nenhum canal: 400', async () => {
        await expect(service.create('user-1', base)).rejects.toThrow(BadRequestException);
      });
    });

    describe('runOnce', () => {
      const targetsCreated = () =>
        prisma.salesPost.create.mock.calls[0][0].data.targets.create as {
          id?: string;
          connectionId: string;
          status: string;
          message?: string;
          errorMessage?: string;
        }[];

      it('3 canais geram 1 post com 3 alvos, cada um com o próprio link rastreado', async () => {
        prisma.campaign.findFirst.mockResolvedValue({ ...MULTI, approvalMode: 'SEMI_AUTOMATIC' });
        prisma.salesPost.create.mockResolvedValue({ ...createdPost, status: 'DRAFT' });

        await service.runOnce('user-1', 'camp-1');

        expect(prisma.salesPost.create).toHaveBeenCalledTimes(1);
        const targets = targetsCreated();
        expect(targets.map((t) => t.connectionId)).toEqual(['conn-1', 'conn-2', 'conn-3']);
        expect(new Set(targets.map((t) => t.id)).size).toBe(3);
      });

      it('falha em um canal não derruba os outros (BR-PUB-006)', async () => {
        prisma.campaign.findFirst.mockResolvedValue(MULTI);
        prisma.salesPostTarget.findMany.mockImplementation((args: { where: { status?: string } }) =>
          Promise.resolve(
            args.where.status === 'SCHEDULED'
              ? ['conn-1', 'conn-2', 'conn-3'].map((id) => ({
                  id: `t-${id}`,
                  connectionId: id,
                  message: 'm',
                }))
              : prisma.salesPostTarget.update.mock.calls.map(
                  ([arg]: [{ data: { status: string } }]) => ({ status: arg.data.status }),
                ),
          ),
        );
        const publish = jest
          .fn()
          .mockResolvedValueOnce({ success: true })
          .mockResolvedValueOnce({ success: false, errorMessage: 'fora do ar' })
          .mockResolvedValueOnce({ success: true });
        publisherRegistry.resolve.mockReturnValue({ publish });

        await service.runOnce('user-1', 'camp-1');

        expect(publish).toHaveBeenCalledTimes(3);
        const statuses = prisma.salesPostTarget.update.mock.calls.map(
          ([arg]: [{ where: { id: string }; data: { status: string } }]) => [
            arg.where.id,
            arg.data.status,
          ],
        );
        expect(statuses).toEqual([
          ['t-conn-1', 'SENT'],
          ['t-conn-2', 'FAILED'],
          ['t-conn-3', 'SENT'],
        ]);
      });

      it('canal que bateu o teto do dia vira alvo CANCELED com o motivo; os outros publicam', async () => {
        prisma.campaign.findFirst.mockResolvedValue(MULTI);
        planAccess.getChannelPacing.mockResolvedValue({
          maxPostsPerDay: 5,
          minIntervalMinutes: 30,
        });
        publishGuard.blockedChannels.mockResolvedValue(new Map([['conn-2', 'DAILY_CAP_REACHED']]));
        publisherRegistry.resolve.mockReturnValue({
          publish: jest.fn().mockResolvedValue({ success: true }),
        });

        const result = await service.runOnce('user-1', 'camp-1');

        expect(publishGuard.blockedChannels).toHaveBeenCalledWith(
          prisma,
          expect.objectContaining({ userId: 'user-1', maxPostsPerDay: 5, minIntervalMinutes: 30 }),
        );
        const targets = targetsCreated();
        expect(targets.filter((t) => t.status === 'SCHEDULED').map((t) => t.connectionId)).toEqual([
          'conn-1',
          'conn-3',
        ]);
        expect(targets.find((t) => t.status === 'CANCELED')).toMatchObject({
          connectionId: 'conn-2',
          errorMessage: expect.stringContaining('Teto de posts por dia'),
        });
        expect(result).toMatchObject({
          outcome: 'POSTED',
          skippedChannels: [{ connectionId: 'conn-2', reason: 'DAILY_CAP_REACHED' }],
        });
      });

      it('todos os canais no limite: pula a execução, sem criar post nem publicar', async () => {
        prisma.campaign.findFirst.mockResolvedValue(MULTI);
        publishGuard.blockedChannels.mockResolvedValue(
          new Map([
            ['conn-1', 'CADENCE_TOO_SOON'],
            ['conn-2', 'DAILY_CAP_REACHED'],
            ['conn-3', 'CADENCE_TOO_SOON'],
          ]),
        );

        const result = await service.runOnce('user-1', 'camp-1', 'job-1');

        expect(result).toMatchObject({ outcome: 'SKIPPED', reason: 'CHANNELS_AT_CAPACITY' });
        expect(prisma.salesPost.create).not.toHaveBeenCalled();
        expect(publisherRegistry.resolve).not.toHaveBeenCalled();
      });

      it('retry do mesmo job não reaplica o ritmo (o post existente ocuparia o próprio canal)', async () => {
        prisma.campaign.findFirst.mockResolvedValue(MULTI);
        prisma.salesPost.count.mockResolvedValue(1);
        publishGuard.blockedChannels.mockResolvedValue(new Map([['conn-1', 'CADENCE_TOO_SOON']]));
        prisma.salesPost.create.mockRejectedValue(Object.assign(new Error('c'), { code: 'P2002' }));
        prisma.salesPost.findFirst.mockResolvedValue({ ...createdPost, status: 'SENT' });

        await service.runOnce('user-1', 'camp-1', 'job-1');

        expect(publishGuard.blockedChannels).not.toHaveBeenCalled();
      });

      it('rascunho (SEMI_AUTOMATIC) não consulta o ritmo: não ocupa canal', async () => {
        prisma.campaign.findFirst.mockResolvedValue({ ...MULTI, approvalMode: 'SEMI_AUTOMATIC' });
        prisma.salesPost.create.mockResolvedValue({ ...createdPost, status: 'DRAFT' });

        await service.runOnce('user-1', 'camp-1');

        expect(publishGuard.blockedChannels).not.toHaveBeenCalled();
      });

      it('canal desativado fica de fora; com todos desativados a execução é bloqueada', async () => {
        prisma.campaign.findFirst.mockResolvedValue({
          ...MULTI,
          approvalMode: 'SEMI_AUTOMATIC',
          channels: [channel('conn-1', false), channel('conn-2')],
        });
        prisma.salesPost.create.mockResolvedValue({ ...createdPost, status: 'DRAFT' });

        await service.runOnce('user-1', 'camp-1');
        expect(targetsCreated().map((t) => t.connectionId)).toEqual(['conn-2']);

        prisma.campaign.findFirst.mockResolvedValue({
          ...MULTI,
          channels: [channel('conn-1', false)],
          connection: { ...BASE_CAMPAIGN.connection, isActive: false },
        });
        await expect(service.runOnce('user-1', 'camp-1')).rejects.toThrow(ForbiddenException);
      });
    });
  });
});
