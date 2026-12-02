import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { AffiliateLinksService } from '../affiliate-links/affiliate-links.service';
import { PublisherRegistryService } from '../automation/publishers/publisher-registry.service';
import { CredentialCryptoService } from '../shared/crypto/credential-crypto.service';
import { PlanAccessService } from '../shared/plan-access/plan-access.service';
import { PrismaService } from '../shared/prisma/prisma.service';
import { PublicationMessageService } from '../content/publication-message.service';
import { ChannelSignatureService } from '../content/channel-signature.service';
import { RedisService } from '../shared/redis/redis.service';
import { CampaignsService, MAX_PRICE_AGE_HOURS } from './campaigns.service';
import { CampaignQueueService } from './queue/campaign-queue.service';

interface PrismaMock {
  product: { findMany: jest.Mock };
  campaign: { create: jest.Mock; findFirst: jest.Mock; findMany: jest.Mock; updateMany: jest.Mock };
  notification: { create: jest.Mock };
  contentTemplate: { findFirst: jest.Mock };
  socialConnection: { findFirst: jest.Mock };
  salesPost: {
    create: jest.Mock;
    findFirst: jest.Mock;
    findMany: jest.Mock;
    update: jest.Mock;
    count: jest.Mock;
  };
  salesPostTarget: { updateMany: jest.Mock };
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
        affiliateLinks: [{ id: 'l1', userId: 'user-1', marketplace: 'AMAZON', couponId: null }],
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
  };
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
      socialConnection: { findFirst: jest.fn() },
      salesPost: {
        create: jest.fn(),
        findFirst: jest.fn(),
        findMany: jest.fn().mockResolvedValue([]),
        update: jest.fn(),
        count: jest.fn().mockResolvedValue(0),
      },
      salesPostTarget: { updateMany: jest.fn() },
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
    };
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
        { provide: PublisherRegistryService, useValue: publisherRegistry },
        { provide: CampaignQueueService, useValue: campaignQueue },
        {
          provide: AffiliateLinksService,
          useValue: { shortUrlFor: jest.fn().mockReturnValue('https://example.com/r/l1') },
        },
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
            { status: 'FAILED' },
            { status: 'FAILED' },
            { status: 'FAILED' },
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
            { status: 'FAILED' },
            { status: 'SENT' },
            { status: 'FAILED' },
          ]);

          await runWorker();

          expect(prisma.campaign.updateMany).not.toHaveBeenCalled();
          expect(campaignQueue.removeRepeatable).not.toHaveBeenCalled();
        });

        it('menos de 3 posts no histórico não pausa', async () => {
          prisma.salesPost.findMany.mockResolvedValue([{ status: 'FAILED' }, { status: 'FAILED' }]);

          await runWorker();

          expect(prisma.campaign.updateMany).not.toHaveBeenCalled();
        });

        it('falha numa execução manual (sem jobId) não pausa', async () => {
          prisma.salesPost.findMany.mockResolvedValue([
            { status: 'FAILED' },
            { status: 'FAILED' },
            { status: 'FAILED' },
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
      expect(message).toBe("AT&T Men's\nhttps://example.com/r/l1");
      expect(message).not.toContain('&amp;');
      expect(message).not.toContain('&#39;');
    });

    describe('seleção elegível (#125)', () => {
      const ownLink = (id: string) => ({
        id,
        userId: 'user-1',
        marketplace: 'AMAZON',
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
          'https://example.com/r/l1',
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
                { id: 'l1', userId: 'user-1', marketplace: 'AMAZON', couponId: 'c1' },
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
                { id: 'l1', userId: 'user-1', marketplace: 'AMAZON', couponId: null },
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
      const updatePost = { op: 'salesPost.update' };
      const updateTargets = { op: 'salesPostTarget.updateMany' };
      prisma.salesPost.update.mockReturnValue(updatePost);
      prisma.salesPostTarget.updateMany.mockReturnValue(updateTargets);
      prisma.$transaction
        .mockImplementationOnce((cb: (tx: unknown) => unknown) => cb(prisma))
        .mockResolvedValue([{ id: 'post-1', message: 'Produto', status: 'ASSISTED' }]);

      const result = await service.runOnce('user-1', 'camp-1');

      expect(prisma.salesPost.update).toHaveBeenCalledWith(
        expect.objectContaining({ data: { status: 'ASSISTED' } }),
      );
      expect(prisma.salesPostTarget.updateMany).toHaveBeenCalledWith(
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
      // As operações do $transaction são as promessas devolvidas por update/updateMany: sem retorno
      // elas seriam `undefined` e o `toHaveBeenCalledWith` abaixo não provaria nada (Jest 30 recusa
      // `objectContaining({})` contra undefined).
      const updatePost = { op: 'salesPost.update' };
      const updateTargets = { op: 'salesPostTarget.updateMany' };
      prisma.salesPost.update.mockReturnValue(updatePost);
      prisma.salesPostTarget.updateMany.mockReturnValue(updateTargets);
      prisma.$transaction
        .mockImplementationOnce((cb: (tx: unknown) => unknown) => cb(prisma))
        .mockResolvedValue([{ id: 'post-1', message: 'Produto', status: 'FAILED' }]);

      const result = await service.runOnce('user-1', 'camp-1');

      expect(publisher.publish).toHaveBeenCalledTimes(1);
      expect(prisma.$transaction).toHaveBeenCalledWith([updatePost, updateTargets]);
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

        expect(prisma.salesPostTarget.updateMany).toHaveBeenCalledWith(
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

        expect(prisma.socialConnection.findFirst).toHaveBeenCalledWith({
          where: { id: 'conn-1', userId: 'user-1' },
          select: { id: true, platform: true, credential: true },
        });
        expect(credentialCrypto.decrypt).toHaveBeenCalledWith('enc');
        expect(publisherRegistry.resolve).toHaveBeenCalledWith('TELEGRAM');
        // A Z-API recusa a publicação sem o contexto { userId, connectionId } (zapi.publisher.ts).
        expect(publisher.publish).toHaveBeenCalledWith(
          'decrypted',
          { message: expect.any(String) },
          { userId: 'user-1', connectionId: 'conn-1' },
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
      expect(prisma.salesPostTarget.updateMany).toHaveBeenCalledWith(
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
                { id: 'link-1', userId: 'user-1', marketplace: 'AMAZON', couponId: null },
              ],
            },
          },
        ],
      });

      it('quando runOnce monta o post, gera um shortUrl com `?t=<salesPostTargetId>` e cria o target com esse mesmo id', async () => {
        const shortUrlFor = module.get<{ shortUrlFor: jest.Mock }>(
          AffiliateLinksService,
        ).shortUrlFor;
        shortUrlFor.mockImplementation(
          (linkId: string, targetId: string) => `https://short/${linkId}?t=${targetId}`,
        );
        prisma.campaign.findFirst.mockResolvedValue(withExistingLink());
        prisma.salesPost.create.mockResolvedValue({ id: 'p1', message: '', status: 'DRAFT' });

        await service.runOnce('user-1', 'camp-1');

        const createArgs = prisma.salesPost.create.mock.calls[0][0];
        const targetCreate = createArgs.data.targets.create[0];
        const [shortUrlLinkId, shortUrlTargetId] = shortUrlFor.mock.calls[0];

        expect(shortUrlLinkId).toBe('link-1');
        expect(shortUrlTargetId).toBe(targetCreate.id);
        expect(createArgs.data.message).toContain(`?t=${targetCreate.id}`);
      });

      it('quando runOnce roda duas vezes pra mesma campanha/produto, gera ids de target (e URLs) diferentes', async () => {
        const shortUrlFor = module.get<{ shortUrlFor: jest.Mock }>(
          AffiliateLinksService,
        ).shortUrlFor;
        shortUrlFor.mockImplementation(
          (linkId: string, targetId: string) => `https://short/${linkId}?t=${targetId}`,
        );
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

  // #479: preço conferido há muito tempo não é publicado sozinho.
  describe('preço velho (#479)', () => {
    const hoursAgo = (h: number) => new Date(Date.now() - h * 3_600_000);
    const withPriceChecked = (priceCheckedAt: Date | null) => ({
      ...BASE_CAMPAIGN,
      products: [{ product: { ...BASE_CAMPAIGN.products[0].product, priceCheckedAt } }],
    });

    beforeEach(() => {
      prisma.feedback.groupBy.mockResolvedValue([]);
      prisma.socialConnection.findFirst.mockResolvedValue({ platform: 'TELEGRAM' });
      prisma.salesPost.create.mockResolvedValue({ id: 'p', message: 'm', status: 'DRAFT' });
    });

    it('priceCheckedAt acima do limite: pula a execução com STALE_PRICE, sem criar post', async () => {
      prisma.campaign.findFirst.mockResolvedValue(withPriceChecked(hoursAgo(MAX_PRICE_AGE_HOURS + 1)));

      const result = await service.runOnce('user-1', 'camp-1');

      expect(result).toEqual({ outcome: 'SKIPPED', reason: 'STALE_PRICE' });
      expect(prisma.salesPost.create).not.toHaveBeenCalled();
    });

    it('preço recente publica', async () => {
      prisma.campaign.findFirst.mockResolvedValue(withPriceChecked(hoursAgo(1)));

      const result = await service.runOnce('user-1', 'camp-1');

      expect(result.outcome).toBe('POSTED');
    });

    it('priceCheckedAt nulo (produto anterior à coluna) é desconhecido, não velho', async () => {
      prisma.campaign.findFirst.mockResolvedValue(withPriceChecked(null));

      const result = await service.runOnce('user-1', 'camp-1');

      expect(result.outcome).toBe('POSTED');
    });
  });
});
