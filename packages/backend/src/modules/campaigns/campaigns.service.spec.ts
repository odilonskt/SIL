import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { AffiliateLinksService } from '../affiliate-links/affiliate-links.service';
import { PublisherRegistryService } from '../automation/publishers/publisher-registry.service';
import { CredentialCryptoService } from '../shared/crypto/credential-crypto.service';
import { PlanAccessService } from '../shared/plan-access/plan-access.service';
import { PrismaService } from '../shared/prisma/prisma.service';
import { CampaignsService } from './campaigns.service';
import { CampaignQueueService } from './queue/campaign-queue.service';

interface PrismaMock {
  product: { findMany: jest.Mock };
  campaign: {
    create: jest.Mock;
    findFirst: jest.Mock;
    findMany: jest.Mock;
    updateMany: jest.Mock;
  };
  contentTemplate: { findFirst: jest.Mock };
  socialConnection: { findFirst: jest.Mock };
  salesPost: { create: jest.Mock; findFirst: jest.Mock; update: jest.Mock };
  salesPostTarget: { updateMany: jest.Mock };
  auditLog: { create: jest.Mock };
  feedback: { groupBy: jest.Mock };
  coupon: { findMany: jest.Mock };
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
  connectionId: 'conn-1',
  connection: { platform: 'TELEGRAM', isActive: true, credential: 'enc' },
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
        affiliateLinks: [],
      },
    },
  ],
};

describe('CampaignsService', () => {
  let service: CampaignsService;
  let prisma: PrismaMock;
  let planAccess: {
    hasAutomationAccess: jest.Mock;
    assertUserActive: jest.Mock;
    assertCanPublish: jest.Mock;
  };
  let campaignQueue: { upsertRepeatable: jest.Mock; removeRepeatable: jest.Mock };
  let publisherRegistry: { resolve: jest.Mock };
  let credentialCrypto: { decrypt: jest.Mock };
  let module: TestingModule;

  beforeEach(async () => {
    prisma = {
      product: { findMany: jest.fn() },
      campaign: {
        create: jest.fn(),
        findFirst: jest.fn(),
        findMany: jest.fn().mockResolvedValue([]),
        updateMany: jest.fn(),
      },
      contentTemplate: { findFirst: jest.fn() },
      socialConnection: {
        findFirst: jest.fn().mockResolvedValue({ platform: 'TELEGRAM', credential: 'enc' }),
      },
      salesPost: { create: jest.fn(), findFirst: jest.fn(), update: jest.fn() },
      salesPostTarget: { updateMany: jest.fn() },
      auditLog: { create: jest.fn() },
      feedback: { groupBy: jest.fn() },
      coupon: { findMany: jest.fn().mockResolvedValue([]) },
      $transaction: jest.fn(),
    };
    planAccess = {
      hasAutomationAccess: jest.fn(),
      assertUserActive: jest.fn().mockResolvedValue(undefined),
      assertCanPublish: jest.fn().mockResolvedValue(undefined),
    };
    campaignQueue = { upsertRepeatable: jest.fn(), removeRepeatable: jest.fn() };
    publisherRegistry = { resolve: jest.fn() };
    credentialCrypto = { decrypt: jest.fn().mockReturnValue('decrypted') };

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

  describe('runOnce (idempotência)', () => {
    beforeEach(() => {
      planAccess.hasAutomationAccess.mockResolvedValue(true);
      prisma.feedback.groupBy.mockResolvedValue([]);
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

        await expect(service.runOnce('user-1', 'camp-1')).rejects.toThrow(/cupom válido/);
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
        expect(r.product.id).toBe('prod-1');
      });

      it.each(['{cupom}', '{validade}'])(
        'template com %s e cupom expirado: pula a oferta, sem SalesPost',
        async (variable) => {
          prisma.campaign.findFirst.mockResolvedValue({
            ...withCouponLink(),
            template: { body: `{nome} {link} ${variable}` },
          });
          prisma.coupon.findMany.mockResolvedValue([]);

          await expect(service.runOnce('user-1', 'camp-1')).rejects.toThrow(/cupom válido/);
          expect(prisma.salesPost.create).not.toHaveBeenCalled();
        },
      );

      it('template sem variaveis de cupom segue enviando mesmo com cupom invalido (sem aviso)', async () => {
        prisma.campaign.findFirst.mockResolvedValue({
          ...withCouponLink(),
          template: { body: '{nome} {link}' },
        });
        prisma.coupon.findMany.mockResolvedValue([]);
        prisma.salesPost.create.mockResolvedValue({ id: 'p', message: '', status: 'DRAFT' });

        await service.runOnce('user-1', 'camp-1');
        const message = prisma.salesPost.create.mock.calls[0][0].data.message as string;
        expect(message).not.toContain('link de afiliado');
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
      expect(result.salesPost.status).toBe('DRAFT');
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
      prisma.$transaction.mockResolvedValue([{ id: 'post-1', message: 'Produto', status: 'SENT' }]);

      const result = await service.runOnce('user-1', 'camp-1');

      expect(publisher.publish).toHaveBeenCalled();
      expect(result.salesPost.status).toBe('SENT');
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
      prisma.$transaction.mockResolvedValue([
        { id: 'post-1', message: 'Produto', status: 'FAILED' },
      ]);

      const result = await service.runOnce('user-1', 'camp-1');

      expect(publisher.publish).toHaveBeenCalledTimes(1);
      expect(prisma.$transaction).toHaveBeenCalledWith([updatePost, updateTargets]);
      expect(prisma.salesPost.update).toHaveBeenCalledWith(
        expect.objectContaining({ data: { status: 'FAILED' } }),
      );
      expect(result.salesPost.status).toBe('FAILED');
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
        prisma.$transaction.mockResolvedValue([
          { id: 'existing-post', message: 'mensagem gravada', status: 'SENT' },
        ]);

        const result = await service.runOnce('user-1', 'camp-1', 'job-1');

        expect(prisma.salesPost.findFirst).toHaveBeenCalledWith(
          expect.objectContaining({
            where: { campaignId: 'camp-1', jobId: 'job-1', userId: 'user-1' },
          }),
        );
        expect(publisher.publish).toHaveBeenCalledTimes(1);
        expect(publisher.publish).toHaveBeenCalledWith('decrypted', {
          message: 'mensagem gravada',
        });
        expect(prisma.salesPost.update).toHaveBeenCalledWith(
          expect.objectContaining({ where: { id: 'existing-post' }, data: { status: 'SENT' } }),
        );
        expect(result.salesPost.status).toBe('SENT');
      });

      it('post SCHEDULED: fecha como FAILED quando o publisher falha', async () => {
        prisma.campaign.findFirst.mockResolvedValue(AUTO);
        prisma.salesPost.findFirst.mockResolvedValue(existing('SCHEDULED'));
        publisherRegistry.resolve.mockReturnValue({
          publish: jest.fn().mockResolvedValue({ success: false }),
        });
        prisma.$transaction.mockResolvedValue([{ id: 'existing-post', status: 'FAILED' }]);

        const result = await service.runOnce('user-1', 'camp-1', 'job-1');

        expect(result.salesPost.status).toBe('FAILED');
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
      prisma.$transaction.mockResolvedValue([{ id: 'post-1', status: 'FAILED' }]);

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
      expect(result.salesPost.status).toBe('FAILED');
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
      prisma.$transaction.mockResolvedValue([{ id: 'post-1', status: 'FAILED' }]);

      const result = await service.runOnce('user-1', 'camp-1');

      expect(result.salesPost.status).toBe('FAILED');
    });
  });

  describe('minimização de resposta (#35)', () => {
    const collectKeys = (value: unknown, acc = new Set<string>()): Set<string> => {
      if (Array.isArray(value)) value.forEach((v) => collectKeys(v, acc));
      else if (value && typeof value === 'object') {
        for (const [k, v] of Object.entries(value)) {
          acc.add(k);
          collectKeys(v, acc);
        }
      }
      return acc;
    };
    const CREATE_DTO = {
      name: 'c',
      templateId: 't1',
      connectionId: 'conn-1',
      productIds: ['prod-1'],
      intervalMinutes: 60,
      approvalMode: 'SEMI_AUTOMATIC' as const,
    };

    const calls: [string, () => Promise<unknown>, () => jest.Mock][] = [
      ['create', () => service.create('user-1', CREATE_DTO), () => prisma.campaign.create],
      ['findOne', () => service.findOne('user-1', 'camp-1'), () => prisma.campaign.findFirst],
      [
        'update',
        () => service.update('user-1', 'camp-1', { name: 'n' }),
        () => prisma.campaign.findFirst,
      ],
    ];

    it.each(calls)(
      '%s: consulta com select na conexão e links só do solicitante',
      async (_n, run, spy) => {
        prisma.contentTemplate.findFirst.mockResolvedValue({ id: 't1' });
        prisma.socialConnection.findFirst.mockResolvedValue({ id: 'conn-1' });
        prisma.product.findMany.mockResolvedValue([{ id: 'prod-1' }]);
        prisma.campaign.findFirst.mockResolvedValue(BASE_CAMPAIGN);
        prisma.campaign.create.mockResolvedValue(BASE_CAMPAIGN);
        prisma.campaign.updateMany.mockResolvedValue({ count: 1 });
        await run();

        const args = spy().mock.calls.at(-1)![0];
        expect(args.include.connection).toEqual({
          select: { id: true, platform: true, label: true, isActive: true },
        });
        const links = args.include.products.select.product.select.affiliateLinks;
        expect(links.where).toEqual({ userId: 'user-1' });
        expect(links.select).toEqual({ id: true, marketplace: true, generatedUrl: true });
        const keys = collectKeys(args.include);
        expect(keys.has('credential')).toBe(false);
        expect(keys.has('suggestedByUserId')).toBe(false);
      },
    );

    it('findAll: mesma consulta mínima', async () => {
      await service.findAll('user-1');
      const args = prisma.campaign.findMany.mock.calls[0][0];
      expect(args.include.products.select.product.select.affiliateLinks.where).toEqual({
        userId: 'user-1',
      });
      expect(collectKeys(args.include).has('credential')).toBe(false);
    });

    describe('runOnce lê a credencial pela consulta própria', () => {
      const AUTO = { ...BASE_CAMPAIGN, approvalMode: 'AUTOMATIC' };

      beforeEach(() => {
        planAccess.hasAutomationAccess.mockResolvedValue(true);
        prisma.feedback.groupBy.mockResolvedValue([]);
      });

      it('publica com a credencial de socialConnection.findFirst({ id, userId })', async () => {
        prisma.campaign.findFirst.mockResolvedValue(AUTO);
        prisma.socialConnection.findFirst.mockResolvedValue({
          platform: 'DISCORD',
          credential: 'enc-db',
        });
        prisma.salesPost.create.mockResolvedValue({ id: 'p', message: 'm', status: 'SCHEDULED' });
        const publisher = { publish: jest.fn().mockResolvedValue({ success: true }) };
        publisherRegistry.resolve.mockReturnValue(publisher);
        prisma.$transaction.mockResolvedValue([{ id: 'p', message: 'm', status: 'SENT' }]);

        await service.runOnce('user-1', 'camp-1');

        expect(prisma.socialConnection.findFirst).toHaveBeenCalledWith({
          where: { id: 'conn-1', userId: 'user-1' },
          select: { platform: true, credential: true },
        });
        expect(publisherRegistry.resolve).toHaveBeenCalledWith('DISCORD');
        expect(credentialCrypto.decrypt).toHaveBeenCalledWith('enc-db');
      });

      it('conexão não encontrada: 404, nada criado nem publicado', async () => {
        prisma.campaign.findFirst.mockResolvedValue(AUTO);
        prisma.socialConnection.findFirst.mockResolvedValue(null);

        await expect(service.runOnce('user-1', 'camp-1')).rejects.toThrow(NotFoundException);
        expect(prisma.salesPost.create).not.toHaveBeenCalled();
        expect(publisherRegistry.resolve).not.toHaveBeenCalled();
      });

      it('a consulta de execução também filtra affiliateLinks por userId', async () => {
        prisma.campaign.findFirst.mockResolvedValue(BASE_CAMPAIGN);
        prisma.salesPost.create.mockResolvedValue({ id: 'p', message: 'm', status: 'DRAFT' });
        await service.runOnce('user-1', 'camp-1');
        const args = prisma.campaign.findFirst.mock.calls[0][0];
        expect(args.include.products.select.product.select.affiliateLinks.where).toEqual({
          userId: 'user-1',
        });
        expect(collectKeys(args.include).has('credential')).toBe(false);
      });
    });
  });
});
