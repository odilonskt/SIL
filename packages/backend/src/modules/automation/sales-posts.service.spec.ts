import {
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { CredentialCryptoService } from '../shared/crypto/credential-crypto.service';
import { PlanAccessService } from '../shared/plan-access/plan-access.service';
import { PrismaService } from '../shared/prisma/prisma.service';
import { PublicationMessageService } from '../content/publication-message.service';
import { ChannelSignatureService } from '../content/channel-signature.service';
import { ProductCheckService } from './product-check.service';
import { PublishGuardService } from './publish-guard.service';
import { PublisherRegistryService } from './publishers/publisher-registry.service';
import { SalesPostDispatchQueueService } from './queue/sales-post-dispatch-queue.service';
import { RetryableDispatchError } from './retryable-dispatch.error';
import { SalesPostsService } from './sales-posts.service';

interface PrismaMock {
  socialConnection: { findMany: jest.Mock };
  affiliateLink: { findFirst: jest.Mock };
  salesPost: {
    create: jest.Mock;
    findFirst: jest.Mock;
    findMany: jest.Mock;
    findUnique: jest.Mock;
    update: jest.Mock;
    updateMany: jest.Mock;
  };
  salesPostTarget: { findMany: jest.Mock; findFirst: jest.Mock; updateMany: jest.Mock };
  auditLog: { create: jest.Mock };
  $executeRaw: jest.Mock;
  $transaction: jest.Mock;
}

describe('SalesPostsService', () => {
  let service: SalesPostsService;
  let prisma: PrismaMock;
  let planAccess: {
    assertUserActive: jest.Mock;
    assertCanPublish: jest.Mock;
    getChannelPacing: jest.Mock;
    hasAutomationAccess: jest.Mock;
    assertCanUsePlatforms: jest.Mock;
    getEnabledPlatforms: jest.Mock;
  };
  let dispatchQueue: { enqueue: jest.Mock };
  let publisherRegistry: { resolve: jest.Mock };
  let credentialCrypto: { decrypt: jest.Mock };
  let publishGuard: {
    assertCadence: jest.Mock;
    assertDailyCap: jest.Mock;
    assertNoDuplicate: jest.Mock;
  };
  let productCheck: { blockReason: jest.Mock };
  let signatures: { resolveForTarget: jest.Mock };

  beforeEach(async () => {
    prisma = {
      socialConnection: { findMany: jest.fn() },
      affiliateLink: { findFirst: jest.fn() },
      salesPost: {
        create: jest.fn(),
        findFirst: jest.fn(),
        findMany: jest.fn().mockResolvedValue([]),
        findUnique: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      salesPostTarget: { findMany: jest.fn(), findFirst: jest.fn(), updateMany: jest.fn() },
      auditLog: { create: jest.fn().mockResolvedValue({}) },
      $executeRaw: jest.fn().mockResolvedValue(1),
      // Forma com callback (approve/reject): o próprio mock faz o papel do `tx`. Forma em lista (dispatch): só resolve.
      $transaction: jest
        .fn()
        .mockImplementation((arg: unknown) =>
          typeof arg === 'function'
            ? (arg as (tx: unknown) => Promise<unknown>)(prisma)
            : Promise.resolve([{ count: 1 }]),
        ),
    };
    planAccess = {
      assertUserActive: jest.fn().mockResolvedValue(undefined),
      assertCanPublish: jest.fn().mockResolvedValue(undefined),
      getChannelPacing: jest
        .fn()
        .mockResolvedValue({ maxPostsPerDay: null, minIntervalMinutes: null }),
      hasAutomationAccess: jest.fn().mockResolvedValue(true),
      assertCanUsePlatforms: jest.fn().mockResolvedValue(undefined),
      // null = sem restrição de plataforma decidida (padrão dos testes antigos).
      getEnabledPlatforms: jest.fn().mockResolvedValue(null),
    };
    dispatchQueue = { enqueue: jest.fn().mockResolvedValue(undefined) };
    publisherRegistry = { resolve: jest.fn() };
    credentialCrypto = { decrypt: jest.fn().mockReturnValue('decrypted') };
    publishGuard = {
      assertCadence: jest.fn().mockResolvedValue(undefined),
      assertDailyCap: jest.fn().mockResolvedValue(undefined),
      assertNoDuplicate: jest.fn().mockResolvedValue(undefined),
    };
    signatures = { resolveForTarget: jest.fn().mockResolvedValue('') };

    productCheck = { blockReason: jest.fn().mockResolvedValue(null) };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SalesPostsService,
        { provide: PrismaService, useValue: prisma },
        { provide: PlanAccessService, useValue: planAccess },
        { provide: PublisherRegistryService, useValue: publisherRegistry },
        { provide: CredentialCryptoService, useValue: credentialCrypto },
        { provide: SalesPostDispatchQueueService, useValue: dispatchQueue },
        { provide: PublishGuardService, useValue: publishGuard },
        PublicationMessageService,
        { provide: ChannelSignatureService, useValue: signatures },
        { provide: ProductCheckService, useValue: productCheck },
      ],
    }).compile();

    service = module.get<SalesPostsService>(SalesPostsService);
  });

  describe('findAll (histórico por destino)', () => {
    it('sem connectionId lista só os posts do usuário', async () => {
      await service.findAll('user-1');

      const where = prisma.salesPost.findMany.mock.calls[0][0].where;
      expect(where).toEqual({ userId: 'user-1' });
    });

    it('com connectionId filtra no banco, sempre dentro dos posts do próprio usuário', async () => {
      await service.findAll('user-1', 'SENT', 20, 'conn-1');

      const where = prisma.salesPost.findMany.mock.calls[0][0].where;
      expect(where).toEqual({
        userId: 'user-1',
        status: 'SENT',
        targets: { some: { connectionId: 'conn-1' } },
      });
    });

    it('com platform filtra no banco (antes do take), dentro dos posts do usuário', async () => {
      await service.findAll('user-1', undefined, undefined, undefined, 'WHATSAPP_ZAPI');

      const where = prisma.salesPost.findMany.mock.calls[0][0].where;
      expect(where).toEqual({
        userId: 'user-1',
        targets: {
          some: {
            OR: [{ connection: { platform: 'WHATSAPP_ZAPI' } }, { platform: 'WHATSAPP_ZAPI' }],
          },
        },
      });
    });
  });

  describe('create (ownership do affiliateLinkId)', () => {
    it('lança ForbiddenException quando o limite mensal de publicações do plano foi atingido', async () => {
      prisma.socialConnection.findMany.mockResolvedValue([{ id: 'conn-1', label: 'Grupo' }]);
      planAccess.assertCanPublish.mockRejectedValue(
        new ForbiddenException('Limite de 500 publicações por mês do seu plano atingido'),
      );

      await expect(
        service.create('user-1', { message: 'oferta', connectionIds: ['conn-1'] }),
      ).rejects.toThrow(ForbiddenException);

      expect(prisma.salesPost.create).not.toHaveBeenCalled();
      expect(dispatchQueue.enqueue).not.toHaveBeenCalled();
    });

    it('plataforma fora do plano (#307, Fase 2): 403 antes de criar o post, os alvos ou enfileirar', async () => {
      prisma.socialConnection.findMany.mockResolvedValue([
        { id: 'conn-1', label: 'Grupo', platform: 'TELEGRAM' },
        { id: 'conn-2', label: 'Servidor', platform: 'DISCORD' },
      ]);
      planAccess.assertCanUsePlatforms.mockRejectedValue(
        new ForbiddenException('A plataforma DISCORD não está incluída no seu plano'),
      );

      await expect(
        service.create('user-1', { message: 'oferta', connectionIds: ['conn-1', 'conn-2'] }),
      ).rejects.toThrow(ForbiddenException);

      expect(planAccess.assertCanUsePlatforms).toHaveBeenCalledWith('user-1', [
        'TELEGRAM',
        'DISCORD',
      ]);
      expect(planAccess.assertCanPublish).not.toHaveBeenCalled();
      expect(prisma.salesPost.create).not.toHaveBeenCalled();
      expect(dispatchQueue.enqueue).not.toHaveBeenCalled();
    });

    it('cota atômica (#63): conta com o cliente da transação, depois da trava e antes de criar', async () => {
      prisma.socialConnection.findMany.mockResolvedValue([{ id: 'conn-1', label: 'Grupo' }]);
      prisma.salesPost.create.mockResolvedValue({ id: 'post-1' });
      prisma.salesPost.findFirst.mockResolvedValue({ id: 'post-1', targets: [] });

      await service.create('user-1', { message: 'oferta', connectionIds: ['conn-1'] });

      expect(planAccess.assertCanPublish).toHaveBeenCalledTimes(1);
      expect(planAccess.assertCanPublish).toHaveBeenCalledWith('user-1', prisma);
      const order = (mock: jest.Mock) => mock.mock.invocationCallOrder[0];
      expect(order(prisma.$executeRaw)).toBeLessThan(order(planAccess.assertCanPublish));
      expect(order(planAccess.assertCanPublish)).toBeLessThan(order(prisma.salesPost.create));
    });

    it.each([
      ['http://loja.com/a.jpg', 'https://loja.com/a.jpg'],
      ['//loja.com/a.jpg', 'https://loja.com/a.jpg'],
      ['https://loja.com/a.jpg', 'https://loja.com/a.jpg'],
      ['data:image/png;base64,AAAA', undefined],
    ])('imagem %s é gravada como %s (o monitor não passa pelo DTO)', async (given, stored) => {
      prisma.socialConnection.findMany.mockResolvedValue([{ id: 'conn-1', label: 'Grupo' }]);
      prisma.salesPost.create.mockResolvedValue({ id: 'post-1' });
      prisma.salesPost.findFirst.mockResolvedValue({ id: 'post-1', targets: [] });

      await service.create('user-1', {
        message: 'oferta',
        connectionIds: ['conn-1'],
        imageUrl: given,
      });

      expect(prisma.salesPost.create.mock.calls[0][0].data.imageUrl).toBe(stored);
    });

    it('lança NotFoundException quando o link de afiliado pertence a outro usuário', async () => {
      prisma.affiliateLink.findFirst.mockResolvedValue(null);

      await expect(
        service.create('user-1', {
          message: 'oferta',
          connectionIds: ['conn-1'],
          affiliateLinkId: 'other-users-link',
        }),
      ).rejects.toThrow(NotFoundException);

      expect(prisma.salesPost.create).not.toHaveBeenCalled();
      expect(dispatchQueue.enqueue).not.toHaveBeenCalled();
    });

    it('lança ForbiddenException quando o produto vinculado ao link ainda não foi aprovado', async () => {
      prisma.affiliateLink.findFirst.mockResolvedValue({ product: { status: 'PENDING' } });

      await expect(
        service.create('user-1', {
          message: 'oferta',
          connectionIds: ['conn-1'],
          affiliateLinkId: 'link-1',
        }),
      ).rejects.toThrow(ForbiddenException);

      expect(prisma.salesPost.create).not.toHaveBeenCalled();
    });

    it('cria e enfileira o dispatch quando o link é do próprio usuário e o produto está aprovado', async () => {
      prisma.affiliateLink.findFirst.mockResolvedValue({ product: { status: 'APPROVED' } });
      prisma.socialConnection.findMany.mockResolvedValue([{ id: 'conn-1' }]);
      prisma.salesPost.create.mockResolvedValue({ id: 'post-1' });
      prisma.salesPost.findFirst.mockResolvedValue({ id: 'post-1', targets: [] });

      await service.create('user-1', {
        message: 'oferta',
        connectionIds: ['conn-1'],
        affiliateLinkId: 'link-1',
      });

      expect(dispatchQueue.enqueue).toHaveBeenCalledWith('post-1');
    });

    it('intervalo mínimo por canal (#68): checa a cadência sob a trava do usuário, antes de criar', async () => {
      prisma.socialConnection.findMany.mockResolvedValue([{ id: 'conn-1', label: 'Grupo' }]);
      prisma.salesPost.create.mockResolvedValue({ id: 'post-1' });
      prisma.salesPost.findFirst.mockResolvedValue({ id: 'post-1', targets: [] });

      await service.create('user-1', { message: 'oferta', connectionIds: ['conn-1'] });

      expect(prisma.$executeRaw).toHaveBeenCalled();
      expect(publishGuard.assertCadence).toHaveBeenCalledWith(prisma, {
        userId: 'user-1',
        targets: [{ id: 'conn-1', label: 'Grupo' }],
        when: expect.any(Date),
      });
      expect(prisma.$executeRaw.mock.invocationCallOrder[0]).toBeLessThan(
        publishGuard.assertCadence.mock.invocationCallOrder[0],
      );
    });

    it('teto de posts por dia e intervalo do plano (#478) chegam ao guard', async () => {
      prisma.socialConnection.findMany.mockResolvedValue([{ id: 'conn-1', label: 'Grupo' }]);
      prisma.salesPost.create.mockResolvedValue({ id: 'post-1' });
      prisma.salesPost.findFirst.mockResolvedValue({ id: 'post-1', targets: [] });
      planAccess.getChannelPacing.mockResolvedValue({ maxPostsPerDay: 3, minIntervalMinutes: 45 });

      await service.create('user-1', { message: 'oferta', connectionIds: ['conn-1'] });

      expect(publishGuard.assertCadence).toHaveBeenCalledWith(
        prisma,
        expect.objectContaining({ minIntervalMinutes: 45 }),
      );
      expect(publishGuard.assertDailyCap).toHaveBeenCalledWith(
        prisma,
        expect.objectContaining({ userId: 'user-1', maxPostsPerDay: 3 }),
      );
    });

    it('canal com publicação recente (#68): 429 da cadência, sem criar nem enfileirar', async () => {
      prisma.socialConnection.findMany.mockResolvedValue([{ id: 'conn-1', label: 'Grupo' }]);
      publishGuard.assertCadence.mockRejectedValue(
        new HttpException({ code: 'CADENCE_TOO_SOON' }, HttpStatus.TOO_MANY_REQUESTS),
      );

      await expect(
        service.create('user-1', { message: 'oferta', connectionIds: ['conn-1'] }),
      ).rejects.toMatchObject({ status: 429 });
      expect(prisma.salesPost.create).not.toHaveBeenCalled();
      expect(dispatchQueue.enqueue).not.toHaveBeenCalled();
    });

    describe('falha ao enfileirar o envio (#60)', () => {
      const input = { message: 'oferta', connectionIds: ['conn-1'] };
      let errorLog: jest.SpyInstance;

      beforeEach(() => {
        // O serviço loga o erro de propósito; sem isso a saída do Jest fica poluída.
        errorLog = jest.spyOn(Logger.prototype, 'error').mockImplementation();
        prisma.socialConnection.findMany.mockResolvedValue([{ id: 'conn-1' }]);
        prisma.salesPost.create.mockResolvedValue({ id: 'post-1' });
        dispatchQueue.enqueue.mockRejectedValue(new Error('redis fora: segredo-interno'));
      });

      afterEach(() => {
        errorLog.mockRestore();
      });

      it('fecha o post e os alvos como FAILED, com o motivo, e devolve 503', async () => {
        await expect(service.create('user-1', input)).rejects.toBeInstanceOf(
          ServiceUnavailableException,
        );

        expect(prisma.salesPostTarget.updateMany).toHaveBeenCalledWith({
          where: { salesPostId: 'post-1', status: 'SCHEDULED' },
          data: { status: 'FAILED', errorMessage: 'Falha ao enfileirar o envio' },
        });
        expect(prisma.salesPost.updateMany).toHaveBeenCalledWith({
          where: { id: 'post-1', status: 'SCHEDULED' },
          data: { status: 'FAILED' },
        });
      });

      it('não vaza o erro original na mensagem devolvida ao usuário', async () => {
        await expect(service.create('user-1', input)).rejects.toThrow(
          'Não foi possível enfileirar o envio agora. Tente novamente em instantes.',
        );
        await expect(service.create('user-1', input)).rejects.not.toThrow('segredo-interno');
      });

      it('devolve o mesmo 503 mesmo quando marcar como FAILED também falha', async () => {
        // 1ª transação = criação do post (#68); a 2ª, que marca FAILED, é a que cai.
        prisma.$transaction
          .mockImplementationOnce((cb: (tx: unknown) => Promise<unknown>) => cb(prisma))
          .mockRejectedValueOnce(new Error('banco fora'));

        await expect(service.create('user-1', input)).rejects.toBeInstanceOf(
          ServiceUnavailableException,
        );
      });
    });
  });

  describe('approve (revalidação de canais na execução)', () => {
    const draft = {
      id: 'post-1',
      message: 'oferta',
      imageUrl: null,
      status: 'DRAFT',
      targets: [{ connectionId: 'conn-1' }, { connectionId: 'conn-2' }],
    };

    it('rascunho de IA: confere intervalo e teto e grava o horário do envio, não o da criação', async () => {
      prisma.salesPost.findFirst
        .mockResolvedValueOnce({ ...draft, apiKeyId: 'key-1' })
        .mockResolvedValueOnce({ id: 'post-1', targets: [] });
      prisma.socialConnection.findMany.mockResolvedValue([{ id: 'conn-1' }, { id: 'conn-2' }]);

      await service.approve('user-1', 'post-1');

      expect(publishGuard.assertCadence).toHaveBeenCalled();
      expect(publishGuard.assertDailyCap).toHaveBeenCalled();
      expect(prisma.salesPost.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          data: { status: 'SCHEDULED', scheduledAt: expect.any(Date) },
        }),
      );
    });

    it('rascunho de IA: recusa o mesmo link no mesmo canal dentro da janela (BR-USER-010)', async () => {
      prisma.salesPost.findFirst.mockResolvedValueOnce({
        ...draft,
        apiKeyId: 'key-1',
        affiliateLinkId: 'link-1',
      });
      prisma.socialConnection.findMany.mockResolvedValue([{ id: 'conn-1' }, { id: 'conn-2' }]);
      publishGuard.assertNoDuplicate.mockRejectedValueOnce(new ConflictException('DUPLICATE_POST'));

      await expect(service.approve('user-1', 'post-1')).rejects.toThrow(ConflictException);

      expect(publishGuard.assertNoDuplicate).toHaveBeenCalledWith(
        prisma,
        expect.objectContaining({ userId: 'user-1', affiliateLinkId: 'link-1' }),
      );
      expect(prisma.salesPost.updateMany).not.toHaveBeenCalled();
      expect(dispatchQueue.enqueue).not.toHaveBeenCalled();
    });

    it('rascunho feito no painel: aprovar não passa pela checagem de repetição', async () => {
      prisma.salesPost.findFirst
        .mockResolvedValueOnce({ ...draft, affiliateLinkId: 'link-1' })
        .mockResolvedValueOnce({ id: 'post-1', targets: [] });
      prisma.socialConnection.findMany.mockResolvedValue([{ id: 'conn-1' }, { id: 'conn-2' }]);

      await service.approve('user-1', 'post-1');

      expect(publishGuard.assertNoDuplicate).not.toHaveBeenCalled();
    });

    it('rejeita quando um canal foi desativado/desconectado após o rascunho ter sido criado', async () => {
      prisma.salesPost.findFirst.mockResolvedValue(draft);
      // só uma das duas conexões do post ainda está ativa e pertence ao usuário
      prisma.socialConnection.findMany.mockResolvedValue([{ id: 'conn-1' }]);

      await expect(service.approve('user-1', 'post-1')).rejects.toThrow(ForbiddenException);

      expect(dispatchQueue.enqueue).not.toHaveBeenCalled();
    });

    describe('cupom vencido (BR-COUP-001)', () => {
      const withCoupon = {
        ...draft,
        message: 'Oferta com o cupom VERAO10',
        affiliateLinkId: 'link-1',
        targets: [
          { connectionId: 'conn-1', message: null },
          { connectionId: 'conn-2', message: null },
        ],
      };

      beforeEach(() => {
        prisma.socialConnection.findMany.mockResolvedValue([{ id: 'conn-1' }, { id: 'conn-2' }]);
      });

      it('recusa aprovar quando o cupom do link venceu e o código está no texto', async () => {
        prisma.salesPost.findFirst.mockResolvedValueOnce(withCoupon);
        prisma.affiliateLink.findFirst
          .mockResolvedValueOnce({ coupon: { code: 'VERAO10' } }) // link tem cupom
          .mockResolvedValueOnce(null); // mas ele não é mais vendável

        await expect(service.approve('user-1', 'post-1')).rejects.toThrow(ConflictException);

        expect(prisma.affiliateLink.findFirst.mock.calls[1][0].where).toMatchObject({
          id: 'link-1',
          userId: 'user-1',
          coupon: { status: 'ACTIVE' },
        });
        expect(prisma.salesPost.updateMany).not.toHaveBeenCalled();
        expect(dispatchQueue.enqueue).not.toHaveBeenCalled();
      });

      it('aprova quando o cupom ainda vale', async () => {
        prisma.salesPost.findFirst
          .mockResolvedValueOnce(withCoupon)
          .mockResolvedValueOnce({ id: 'post-1', targets: [] });
        prisma.affiliateLink.findFirst
          .mockResolvedValueOnce({ coupon: { code: 'VERAO10' } })
          .mockResolvedValueOnce({ id: 'link-1' });

        await service.approve('user-1', 'post-1');

        expect(dispatchQueue.enqueue).toHaveBeenCalledWith('post-1');
      });

      it('cupom vencido que não aparece no texto não bloqueia', async () => {
        prisma.salesPost.findFirst
          .mockResolvedValueOnce({ ...withCoupon, message: 'Oferta sem cupom' })
          .mockResolvedValueOnce({ id: 'post-1', targets: [] });
        prisma.affiliateLink.findFirst.mockResolvedValueOnce({ coupon: { code: 'VERAO10' } });

        await service.approve('user-1', 'post-1');

        expect(prisma.affiliateLink.findFirst).toHaveBeenCalledTimes(1);
        expect(dispatchQueue.enqueue).toHaveBeenCalledWith('post-1');
      });
    });

    it('enfileira o dispatch quando todos os canais continuam ativos e do usuário', async () => {
      prisma.salesPost.findFirst
        .mockResolvedValueOnce(draft)
        .mockResolvedValueOnce({ id: 'post-1', targets: [] });
      prisma.socialConnection.findMany.mockResolvedValue([{ id: 'conn-1' }, { id: 'conn-2' }]);

      await service.approve('user-1', 'post-1');

      // compare-and-set: só sai de DRAFT quem ainda encontra o post em DRAFT (#67)
      expect(prisma.salesPost.updateMany).toHaveBeenCalledWith({
        where: { id: 'post-1', userId: 'user-1', status: 'DRAFT' },
        data: { status: 'SCHEDULED' },
      });
      expect(prisma.salesPostTarget.updateMany).toHaveBeenCalledWith({
        where: { salesPostId: 'post-1', status: 'DRAFT' },
        data: { status: 'SCHEDULED' },
      });
      expect(dispatchQueue.enqueue).toHaveBeenCalledWith('post-1');
    });

    it('cota estourada: aprovar rascunho devolve 403 e o post continua DRAFT (rascunho não consumiu cota)', async () => {
      prisma.salesPost.findFirst.mockResolvedValueOnce(draft);
      prisma.socialConnection.findMany.mockResolvedValue([{ id: 'conn-1' }, { id: 'conn-2' }]);
      planAccess.assertCanPublish.mockRejectedValueOnce(new ForbiddenException('limite'));

      await expect(service.approve('user-1', 'post-1')).rejects.toThrow(ForbiddenException);

      // #63: contada sob a trava do usuário, com o cliente da transação, antes da transição.
      expect(planAccess.assertCanPublish).toHaveBeenCalledWith('user-1', prisma);
      expect(prisma.$executeRaw).toHaveBeenCalled();
      expect(prisma.salesPost.updateMany).not.toHaveBeenCalled();
      expect(dispatchQueue.enqueue).not.toHaveBeenCalled();
    });

    it('aprovar (#63): trava → cota → transição, na mesma transação', async () => {
      prisma.salesPost.findFirst
        .mockResolvedValueOnce(draft)
        .mockResolvedValue({ id: 'post-1', targets: [] });
      prisma.socialConnection.findMany.mockResolvedValue([{ id: 'conn-1' }, { id: 'conn-2' }]);

      await service.approve('user-1', 'post-1');

      const order = (mock: jest.Mock) => mock.mock.invocationCallOrder[0];
      expect(order(prisma.$executeRaw)).toBeLessThan(order(planAccess.assertCanPublish));
      expect(order(planAccess.assertCanPublish)).toBeLessThan(order(prisma.salesPost.updateMany));
    });

    it('rejeitar (#63) não consome cota nem toma a trava de publicação', async () => {
      prisma.salesPost.findFirst
        .mockResolvedValueOnce(draft)
        .mockResolvedValue({ id: 'post-1', targets: [] });

      await service.reject('user-1', 'post-1');

      expect(planAccess.assertCanPublish).not.toHaveBeenCalled();
      expect(prisma.$executeRaw).not.toHaveBeenCalled();
    });

    it('lança NotFoundException se a escrita escopada não afetar nenhuma linha (dono mudou nesse meio-tempo)', async () => {
      prisma.salesPost.findFirst.mockResolvedValueOnce(draft);
      prisma.socialConnection.findMany.mockResolvedValue([{ id: 'conn-1' }, { id: 'conn-2' }]);
      prisma.salesPost.updateMany.mockResolvedValueOnce({ count: 0 });

      await expect(service.approve('user-1', 'post-1')).rejects.toThrow(NotFoundException);
      expect(prisma.salesPostTarget.updateMany).not.toHaveBeenCalled();
      expect(dispatchQueue.enqueue).not.toHaveBeenCalled();
    });

    it('falha ao enfileirar depois de aprovar: fecha como FAILED e devolve 503 (#60)', async () => {
      prisma.salesPost.findFirst.mockResolvedValueOnce(draft);
      prisma.socialConnection.findMany.mockResolvedValue([{ id: 'conn-1' }, { id: 'conn-2' }]);
      dispatchQueue.enqueue.mockRejectedValue(new Error('redis fora'));
      const errorLog = jest.spyOn(Logger.prototype, 'error').mockImplementation();

      await expect(service.approve('user-1', 'post-1')).rejects.toBeInstanceOf(
        ServiceUnavailableException,
      );

      errorLog.mockRestore();
      expect(prisma.salesPost.updateMany).toHaveBeenLastCalledWith({
        where: { id: 'post-1', status: 'SCHEDULED' },
        data: { status: 'FAILED' },
      });
    });
  });

  describe('corrida entre aprovar e rejeitar (#67)', () => {
    const draftPost = {
      id: 'post-1',
      message: 'oferta',
      imageUrl: null,
      targets: [{ connectionId: 'conn-1' }],
    };

    /** Banco simulado no mínimo: o status do post só muda por updateMany e o `where.status` é respeitado. */
    function simulateDatabase() {
      let status = 'DRAFT';
      prisma.salesPost.findFirst.mockImplementation(() =>
        Promise.resolve({ ...draftPost, status }),
      );
      prisma.socialConnection.findMany.mockResolvedValue([{ id: 'conn-1' }]);
      prisma.salesPost.updateMany.mockImplementation(
        ({ where, data }: { where: { status?: string }; data: { status: string } }) => {
          if (where.status !== undefined && where.status !== status) {
            return Promise.resolve({ count: 0 });
          }
          status = data.status;
          return Promise.resolve({ count: 1 });
        },
      );
      return { currentStatus: () => status };
    }

    it('duas aprovações simultâneas: só uma agenda e enfileira, a outra recebe 404', async () => {
      const database = simulateDatabase();

      const results = await Promise.allSettled([
        service.approve('user-1', 'post-1'),
        service.approve('user-1', 'post-1'),
      ]);

      expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
      const loser = results.find((result) => result.status === 'rejected');
      expect((loser as PromiseRejectedResult).reason).toBeInstanceOf(NotFoundException);
      expect(dispatchQueue.enqueue).toHaveBeenCalledTimes(1);
      expect(prisma.salesPostTarget.updateMany).toHaveBeenCalledTimes(1);
      expect(database.currentStatus()).toBe('SCHEDULED');
    });

    it('aprovar e rejeitar ao mesmo tempo: só um vence e o estado fica coerente', async () => {
      const database = simulateDatabase();

      const results = await Promise.allSettled([
        service.approve('user-1', 'post-1'),
        service.reject('user-1', 'post-1'),
      ]);

      expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
      expect(prisma.salesPostTarget.updateMany).toHaveBeenCalledTimes(1);
      // Quem venceu decide: aprovado agenda e enfileira; rejeitado cancela e não enfileira nada.
      const approved = dispatchQueue.enqueue.mock.calls.length === 1;
      expect(database.currentStatus()).toBe(approved ? 'SCHEDULED' : 'CANCELED');
      expect(dispatchQueue.enqueue).toHaveBeenCalledTimes(approved ? 1 : 0);
    });

    it('rejeitar usa o mesmo compare-and-set e não toca nos alvos se perdeu a corrida', async () => {
      prisma.salesPost.findFirst.mockResolvedValueOnce({ ...draftPost, status: 'DRAFT' });
      prisma.salesPost.updateMany.mockResolvedValueOnce({ count: 0 });

      await expect(service.reject('user-1', 'post-1')).rejects.toThrow(NotFoundException);

      expect(prisma.salesPost.updateMany).toHaveBeenCalledWith({
        where: { id: 'post-1', userId: 'user-1', status: 'DRAFT' },
        data: { status: 'CANCELED' },
      });
      expect(prisma.salesPostTarget.updateMany).not.toHaveBeenCalled();
      expect(prisma.auditLog.create).not.toHaveBeenCalled();
    });

    it('duas aprovações simultâneas gravam uma única auditoria (a de quem venceu)', async () => {
      simulateDatabase();

      await Promise.allSettled([
        service.approve('user-1', 'post-1'),
        service.approve('user-1', 'post-1'),
      ]);

      expect(prisma.auditLog.create).toHaveBeenCalledTimes(1);
    });
  });

  describe('auditoria de aprovar e rejeitar (#74)', () => {
    const draftPost = {
      id: 'post-1',
      message: 'oferta',
      imageUrl: null,
      status: 'DRAFT',
      targets: [{ connectionId: 'conn-1' }],
    };

    it('aprovar grava SALES_POST_APPROVED na mesma transação da mudança de estado', async () => {
      prisma.salesPost.findFirst.mockResolvedValue(draftPost);
      prisma.socialConnection.findMany.mockResolvedValue([{ id: 'conn-1' }]);

      await service.approve('user-1', 'post-1');

      expect(prisma.auditLog.create).toHaveBeenCalledWith({
        data: {
          action: 'SALES_POST_APPROVED',
          entity: 'SalesPost',
          entityId: 'post-1',
          userId: 'user-1',
        },
      });
    });

    it('rejeitar grava SALES_POST_REJECTED', async () => {
      prisma.salesPost.findFirst.mockResolvedValue(draftPost);

      await service.reject('user-1', 'post-1');

      expect(prisma.auditLog.create).toHaveBeenCalledWith({
        data: {
          action: 'SALES_POST_REJECTED',
          entity: 'SalesPost',
          entityId: 'post-1',
          userId: 'user-1',
        },
      });
    });

    it('a trilha não guarda o texto do post', async () => {
      prisma.salesPost.findFirst.mockResolvedValue({ ...draftPost, message: 'texto-sigiloso' });

      await service.reject('user-1', 'post-1');

      expect(JSON.stringify(prisma.auditLog.create.mock.calls)).not.toContain('texto-sigiloso');
    });
  });

  describe('findOne: destino assistido (#176)', () => {
    const SALES_POST_MESSAGE = 'oferta do post';
    const detail = (targets: object[], extra: { affiliateLinkId?: string | null } = {}) => ({
      id: 'post-1',
      message: SALES_POST_MESSAGE,
      imageUrl: null,
      affiliateLinkId: null,
      status: 'ASSISTED',
      createdAt: new Date('2026-11-14T10:00:00Z'),
      targets,
      ...extra,
    });
    const assistedTarget = (message: string | null, status = 'ASSISTED') => ({
      id: 'target-1',
      connectionId: 'conn-1',
      status,
      sentAt: null,
      errorMessage: null,
      message,
      connection: { platform: 'WHATSAPP_ASSISTED', label: 'Grupo Ofertas Tech' },
    });

    it('destino ASSISTED traz o texto do destino e o wa.me com o texto codificado', async () => {
      prisma.salesPost.findFirst.mockResolvedValue(
        detail([assistedTarget('Ofertão: https://sil.test/r/abc?t=target-1')]),
      );

      const result = await service.findOne('user-1', 'post-1');

      expect(result.targets[0].assisted).toEqual({
        text: 'Ofertão: https://sil.test/r/abc?t=target-1',
        waMeUrl:
          'https://wa.me/?text=' + encodeURIComponent('Ofertão: https://sil.test/r/abc?t=target-1'),
      });
      expect(result.targets[0].id).toBe('target-1');
    });

    it('emoji vira UTF-8, quebra de linha vira %0A e & vira %26', async () => {
      prisma.salesPost.findFirst.mockResolvedValue(
        detail([assistedTarget('Olá 🔥\nCompre & ganhe')]),
      );

      const result = await service.findOne('user-1', 'post-1');

      expect(result.targets[0].assisted?.waMeUrl).toBe(
        'https://wa.me/?text=Ol%C3%A1%20%F0%9F%94%A5%0ACompre%20%26%20ganhe',
      );
    });

    it('sem texto no destino usa o texto do post (target.message ?? salesPost.message, como o dispatch)', async () => {
      prisma.salesPost.findFirst.mockResolvedValue(detail([assistedTarget(null)]));

      const result = await service.findOne('user-1', 'post-1');

      expect(result.targets[0].assisted).toEqual({
        text: SALES_POST_MESSAGE,
        waMeUrl: 'https://wa.me/?text=' + encodeURIComponent(SALES_POST_MESSAGE),
      });
    });

    describe('texto final do destino (aviso de afiliado e assinatura, BR-PUB-010 e BR-PUB-011)', () => {
      it('post com link de afiliado: o texto e o wa.me levam o aviso, como no envio', async () => {
        prisma.salesPost.findFirst.mockResolvedValue(
          detail([assistedTarget('Ofertão https://sil.test/r/abc?t=t1')], {
            affiliateLinkId: 'link-1',
          }),
        );

        const { targets } = await service.findOne('user-1', 'post-1');

        const finalText = 'Ofertão https://sil.test/r/abc?t=t1\n\n(link de afiliado)';
        expect(targets[0].assisted).toEqual({
          text: finalText,
          waMeUrl: `https://wa.me/?text=${encodeURIComponent(finalText)}`,
        });
      });

      it('assinatura do canal entra depois do aviso, resolvida pelo dono e pela conexão do destino', async () => {
        signatures.resolveForTarget.mockResolvedValue('Siga @loja');
        prisma.salesPost.findFirst.mockResolvedValue(
          detail([assistedTarget('Ofertão https://sil.test/r/abc?t=t1')], {
            affiliateLinkId: 'link-1',
          }),
        );

        const { targets } = await service.findOne('user-1', 'post-1');

        expect(targets[0].assisted?.text).toBe(
          'Ofertão https://sil.test/r/abc?t=t1\n\n(link de afiliado)\n\nSiga @loja',
        );
        expect(signatures.resolveForTarget).toHaveBeenCalledWith('user-1', {
          connectionId: 'conn-1',
          platform: 'WHATSAPP_ASSISTED',
        });
      });

      it('post sem link de afiliado não ganha aviso (seria falso)', async () => {
        prisma.salesPost.findFirst.mockResolvedValue(
          detail([assistedTarget('texto livre')], { affiliateLinkId: null }),
        );

        const { targets } = await service.findOne('user-1', 'post-1');

        expect(targets[0].assisted?.text).toBe('texto livre');
      });

      it('não expõe affiliateLinkId nem connectionId na resposta', async () => {
        prisma.salesPost.findFirst.mockResolvedValue(
          detail([assistedTarget('x')], { affiliateLinkId: 'link-1' }),
        );

        const result = await service.findOne('user-1', 'post-1');

        expect(result).not.toHaveProperty('affiliateLinkId');
        expect(result.targets[0]).not.toHaveProperty('connectionId');
      });

      it('destino que não está ASSISTED não consulta assinatura nenhuma', async () => {
        prisma.salesPost.findFirst.mockResolvedValue(
          detail([assistedTarget('texto', 'SENT')], { affiliateLinkId: 'link-1' }),
        );

        await service.findOne('user-1', 'post-1');

        expect(signatures.resolveForTarget).not.toHaveBeenCalled();
      });
    });

    it('destino que não está ASSISTED (ex.: já SENT) não traz assisted nem o texto do destino', async () => {
      prisma.salesPost.findFirst.mockResolvedValue(
        detail([
          assistedTarget('texto', 'SENT'),
          {
            id: 'target-2',
            status: 'SENT',
            sentAt: null,
            errorMessage: null,
            message: 'texto do telegram',
            connection: { platform: 'TELEGRAM', label: 'Canal' },
          },
        ]),
      );

      const result = await service.findOne('user-1', 'post-1');

      for (const target of result.targets) {
        expect(target).not.toHaveProperty('assisted');
        expect(target).not.toHaveProperty('message');
      }
    });

    it('é escopado pelo dono e a consulta nunca seleciona credencial', async () => {
      prisma.salesPost.findFirst.mockResolvedValue(detail([assistedTarget('x')]));

      const result = await service.findOne('user-1', 'post-1');

      const args = prisma.salesPost.findFirst.mock.calls[0][0];
      expect(args.where).toEqual({ id: 'post-1', userId: 'user-1' });
      expect(JSON.stringify(args.select)).not.toContain('credential');
      expect(JSON.stringify(result)).not.toContain('credential');
      // o texto do destino só sai dentro de `assisted`, nunca solto no alvo
      expect(result.targets[0]).not.toHaveProperty('message');
    });

    it('post de outro usuário continua 404', async () => {
      prisma.salesPost.findFirst.mockResolvedValue(null);

      await expect(service.findOne('user-2', 'post-1')).rejects.toThrow(NotFoundException);
    });
  });

  describe('confirmAssistedSent (#176)', () => {
    const ownedPost = (status: string) => ({
      id: 'post-1',
      message: 'oferta',
      imageUrl: null,
      status,
      createdAt: new Date('2026-11-14T10:00:00Z'),
      targets: [],
    });

    beforeEach(() => {
      prisma.salesPostTarget.updateMany.mockResolvedValue({ count: 1 });
      prisma.salesPost.updateMany.mockResolvedValue({ count: 1 });
      prisma.salesPost.findFirst.mockResolvedValue(ownedPost('ASSISTED'));
    });

    it('fecha o destino e o post como SENT quando era o único pendente e os demais estão SENT', async () => {
      prisma.salesPostTarget.findMany.mockResolvedValue([{ status: 'SENT' }, { status: 'SENT' }]);

      await service.confirmAssistedSent('user-1', 'post-1', 'target-1');

      const [targetCall] = prisma.salesPostTarget.updateMany.mock.calls[0];
      expect(targetCall.data).toEqual({ status: 'SENT', sentAt: expect.any(Date) });
      expect(prisma.salesPost.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({ data: { status: 'SENT' } }),
      );
    });

    it('é compare-and-set pelo dono: where com id, post, status ASSISTED e salesPost.userId', async () => {
      prisma.salesPostTarget.findMany.mockResolvedValue([{ status: 'SENT' }]);

      await service.confirmAssistedSent('user-1', 'post-1', 'target-1');

      expect(prisma.salesPostTarget.updateMany.mock.calls[0][0].where).toEqual({
        id: 'target-1',
        salesPostId: 'post-1',
        status: 'ASSISTED',
        salesPost: { userId: 'user-1' },
      });
    });

    it('post de outro usuário (ou inexistente): 404 sem alterar nada e sem revelar o post', async () => {
      prisma.salesPostTarget.updateMany.mockResolvedValue({ count: 0 });
      prisma.salesPostTarget.findFirst.mockResolvedValue(null);

      await expect(service.confirmAssistedSent('user-2', 'post-1', 'target-1')).rejects.toThrow(
        NotFoundException,
      );

      // a checagem de existência também é escopada pelo dono: não vaza que o destino existe
      expect(prisma.salesPostTarget.findFirst.mock.calls[0][0].where).toEqual({
        id: 'target-1',
        salesPostId: 'post-1',
        salesPost: { userId: 'user-2' },
      });
      expect(prisma.salesPost.update).not.toHaveBeenCalled();
      expect(prisma.salesPost.updateMany).not.toHaveBeenCalled();
    });

    it('destino já SENT (confirmação repetida): 409 sem alterar o post', async () => {
      prisma.salesPostTarget.updateMany.mockResolvedValue({ count: 0 });
      prisma.salesPostTarget.findFirst.mockResolvedValue({ status: 'SENT' });

      await expect(service.confirmAssistedSent('user-1', 'post-1', 'target-1')).rejects.toThrow(
        ConflictException,
      );

      expect(prisma.salesPost.updateMany).not.toHaveBeenCalled();
    });

    it('destino que nunca foi assistido (ex.: SCHEDULED ou FAILED): 409', async () => {
      prisma.salesPostTarget.updateMany.mockResolvedValue({ count: 0 });
      prisma.salesPostTarget.findFirst.mockResolvedValue({ status: 'SCHEDULED' });

      await expect(service.confirmAssistedSent('user-1', 'post-1', 'target-1')).rejects.toThrow(
        ConflictException,
      );
    });

    it('ainda há outro destino ASSISTED: o post continua ASSISTED (sem atualizar o post)', async () => {
      prisma.salesPostTarget.findMany.mockResolvedValue([
        { status: 'SENT' },
        { status: 'ASSISTED' },
      ]);

      await service.confirmAssistedSent('user-1', 'post-1', 'target-1');

      expect(prisma.salesPost.updateMany).not.toHaveBeenCalled();
      expect(prisma.salesPost.update).not.toHaveBeenCalled();
    });

    it('agregação com um destino FAILED: o último confirm-sent fecha o post como FAILED', async () => {
      prisma.salesPostTarget.findMany.mockResolvedValue([{ status: 'SENT' }, { status: 'FAILED' }]);

      await service.confirmAssistedSent('user-1', 'post-1', 'target-1');

      expect(prisma.salesPost.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({ data: { status: 'FAILED' } }),
      );
    });

    it('o post só é atualizado pelo dono e a partir de SCHEDULED ou ASSISTED', async () => {
      prisma.salesPostTarget.findMany.mockResolvedValue([{ status: 'SENT' }]);

      await service.confirmAssistedSent('user-1', 'post-1', 'target-1');

      expect(prisma.salesPost.updateMany.mock.calls[0][0].where).toEqual({
        id: 'post-1',
        userId: 'user-1',
        status: { in: ['SCHEDULED', 'ASSISTED'] },
      });
    });
  });

  describe('dispatch (retry seguro)', () => {
    const target = (connectionId: string, platform = 'TELEGRAM', isActive = true) => ({
      id: `target-${connectionId}`,
      connectionId,
      connection: { platform, credential: `enc-${connectionId}`, isActive },
    });
    const post = (
      targets: unknown[],
      status = 'SCHEDULED',
      extra: { affiliateLinkId?: string | null; imageUrl?: string | null; message?: string } = {},
    ) => ({
      userId: 'owner-1',
      status,
      message: 'oferta',
      imageUrl: null,
      affiliateLinkId: null,
      user: { isActive: true },
      targets,
      ...extra,
    });
    const publishers = (byPlatform: Record<string, jest.Mock>) =>
      publisherRegistry.resolve.mockImplementation((platform: string) => ({
        publish: byPlatform[platform],
      }));
    const writtenFor = (connectionId: string) =>
      prisma.salesPostTarget.updateMany.mock.calls
        .map(([arg]) => arg)
        .find((arg) => arg.where.connectionId === connectionId);
    const claimCallFor = (targetId: string) =>
      prisma.salesPostTarget.updateMany.mock.calls
        .map(([arg]) => arg)
        .find((arg) => arg.where.id === targetId);

    beforeEach(() => {
      // Claim atômico (#67): por padrão todo alvo consegue ser reivindicado (count: 1); os testes de corrida
      // sobrescrevem isso por alvo.
      prisma.salesPostTarget.updateMany.mockResolvedValue({ count: 1 });
    });

    it('dono desativado (BR-USER-004): nada sai, nem no feed público, e os alvos fecham FAILED', async () => {
      prisma.salesPost.findUnique.mockResolvedValue({
        ...post([target('c-tg', 'TELEGRAM'), target('c-feed', 'SAAS_FEED')]),
        user: { isActive: false },
      });
      const telegram = jest.fn().mockResolvedValue({ success: true });
      const feed = jest.fn().mockResolvedValue({ success: true });
      publishers({ TELEGRAM: telegram, SAAS_FEED: feed });
      prisma.salesPostTarget.findMany.mockResolvedValue([
        { status: 'FAILED' },
        { status: 'FAILED' },
      ]);

      await service.dispatch('post-1', 'job-1');

      expect(prisma.salesPost.findUnique.mock.calls[0][0].select.user).toEqual({
        select: { isActive: true },
      });
      expect(telegram).not.toHaveBeenCalled();
      expect(feed).not.toHaveBeenCalled();
      for (const connectionId of ['c-tg', 'c-feed']) {
        expect(writtenFor(connectionId).data).toEqual(
          expect.objectContaining({ status: 'FAILED', errorMessage: 'Conta desativada' }),
        );
      }
    });

    it('plataforma fora do plano (#307, Fase 2): o alvo falha sem publicar e os demais seguem', async () => {
      planAccess.getEnabledPlatforms.mockResolvedValue(new Set(['TELEGRAM']));
      prisma.salesPost.findUnique.mockResolvedValue(
        post([target('c-ok', 'TELEGRAM'), target('c-blocked', 'DISCORD')]),
      );
      const telegram = jest.fn().mockResolvedValue({ success: true });
      const discord = jest.fn().mockResolvedValue({ success: true });
      publishers({ TELEGRAM: telegram, DISCORD: discord });
      prisma.salesPostTarget.findMany.mockResolvedValue([{ status: 'SENT' }, { status: 'FAILED' }]);

      await service.dispatch('post-1', 'job-1');

      expect(planAccess.getEnabledPlatforms).toHaveBeenCalledWith('owner-1');
      expect(discord).not.toHaveBeenCalled();
      expect(telegram).toHaveBeenCalledTimes(1);
      expect(writtenFor('c-blocked').data).toEqual(
        expect.objectContaining({
          status: 'FAILED',
          errorMessage: 'Plataforma não incluída no plano',
        }),
      );
      expect(writtenFor('c-ok').data.status).toBe('SENT');
    });

    it('preço ou estoque (#555): o alvo falha sem publicar, com a mensagem fixa, e confere uma vez por post', async () => {
      productCheck.blockReason.mockResolvedValue('Produto indisponível no marketplace');
      prisma.salesPost.findUnique.mockResolvedValue(
        post([target('c-1', 'TELEGRAM'), target('c-2', 'TELEGRAM')], 'SCHEDULED', {
          affiliateLinkId: 'link-1',
        }),
      );
      const telegram = jest.fn().mockResolvedValue({ success: true });
      publishers({ TELEGRAM: telegram });
      prisma.salesPostTarget.findMany.mockResolvedValue([{ status: 'FAILED' }]);

      await service.dispatch('post-1', 'job-1');

      expect(productCheck.blockReason).toHaveBeenCalledTimes(1);
      expect(productCheck.blockReason).toHaveBeenCalledWith('owner-1', 'link-1');
      expect(telegram).not.toHaveBeenCalled();
      expect(writtenFor('c-1').data).toEqual(
        expect.objectContaining({
          status: 'FAILED',
          errorMessage: 'Produto indisponível no marketplace',
        }),
      );
      expect(writtenFor('c-2').data.status).toBe('FAILED');
    });

    it('lê as plataformas do plano antes do claim (falha na leitura não deixa alvo reivindicado)', async () => {
      planAccess.getEnabledPlatforms.mockRejectedValue(new Error('db fora'));
      prisma.salesPost.findUnique.mockResolvedValue(post([target('c-1', 'TELEGRAM')]));

      await expect(service.dispatch('post-1', 'job-1')).rejects.toThrow('db fora');

      expect(prisma.salesPostTarget.updateMany).not.toHaveBeenCalled();
    });

    it('post sem nenhum alvo fecha como FAILED, nunca SENT (canal removido entre agendar e despachar, #70)', async () => {
      prisma.salesPost.findUnique.mockResolvedValue(post([]));
      prisma.salesPostTarget.findMany.mockResolvedValue([]);

      await expect(service.dispatch('post-1', 'job-1')).resolves.toBeUndefined();

      expect(publisherRegistry.resolve).not.toHaveBeenCalled();
      expect(prisma.salesPost.update).toHaveBeenCalledWith({
        where: { id: 'post-1' },
        data: { status: 'FAILED' },
      });
    });

    it('loga uma linha por alvo com plataforma, conexão, success e retryable, sem o texto de erro (#74)', async () => {
      const log = jest.spyOn(Logger.prototype, 'log').mockImplementation();
      const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
      prisma.salesPost.findUnique.mockResolvedValue(
        post([target('c-ok', 'TELEGRAM'), target('c-bad', 'DISCORD')]),
      );
      publishers({
        TELEGRAM: jest.fn().mockResolvedValue({ success: true }),
        DISCORD: jest
          .fn()
          .mockResolvedValue({ success: false, errorMessage: 'token=SEGREDO', retryable: false }),
      });
      prisma.salesPostTarget.findMany.mockResolvedValue([{ status: 'SENT' }, { status: 'FAILED' }]);

      await service.dispatch('post-1', 'job-1');

      const lines = [...log.mock.calls, ...warn.mock.calls].map(([line]) => String(line));
      log.mockRestore();
      warn.mockRestore();
      expect(lines).toEqual(
        expect.arrayContaining([
          expect.stringMatching(/c-ok \(TELEGRAM\): success=true retryable=false/),
          expect.stringMatching(/c-bad \(DISCORD\): success=false retryable=false/),
        ]),
      );
      expect(lines.join('\n')).not.toContain('SEGREDO');
    });

    it.each([
      [false, 'willRetry=true'],
      [true, 'willRetry=false'],
    ])(
      'falha transitória com última tentativa=%s: o log diz %s, igual ao que fica gravado (#74)',
      async (isLastAttempt, expected) => {
        const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
        prisma.salesPost.findUnique.mockResolvedValue(post([target('c-1', 'TELEGRAM')]));
        publishers({ TELEGRAM: jest.fn().mockResolvedValue({ success: false, retryable: true }) });
        prisma.salesPostTarget.findMany.mockResolvedValue([{ status: 'SCHEDULED' }]);

        await expect(service.dispatch('post-1', 'job-1', isLastAttempt)).rejects.toBeInstanceOf(
          RetryableDispatchError,
        );

        const lines = warn.mock.calls.map(([line]) => String(line));
        warn.mockRestore();
        expect(
          lines.some((line) => line.includes('c-1 (TELEGRAM)') && line.includes(expected)),
        ).toBe(true);
        // O que fica gravado concorda com o log: só continua SCHEDULED quando ainda há retry.
        expect(writtenFor('c-1').data.status).toBe(isLastAttempt ? 'FAILED' : 'SCHEDULED');
      },
    );

    it('consulta só alvos SCHEDULED', async () => {
      prisma.salesPost.findUnique.mockResolvedValue(post([]));
      prisma.salesPostTarget.findMany.mockResolvedValue([{ status: 'SENT' }]);

      await service.dispatch('post-1', 'job-1');

      expect(prisma.salesPost.findUnique.mock.calls[0][0].select.targets.where).toEqual({
        status: 'SCHEDULED',
      });
    });

    it('texto por alvo (composer, #208): publica target.message e cai em salesPost.message quando nulo', async () => {
      const publishA = jest.fn().mockResolvedValue({ success: true });
      const publishB = jest.fn().mockResolvedValue({ success: true });
      prisma.salesPost.findUnique.mockResolvedValue(
        post([
          { ...target('conn-a', 'TELEGRAM'), message: 'texto do A\n\n— assinatura' },
          { ...target('conn-b', 'DISCORD'), message: null },
        ]),
      );
      publishers({ TELEGRAM: publishA, DISCORD: publishB });
      prisma.salesPostTarget.findMany.mockResolvedValue([{ status: 'SENT' }, { status: 'SENT' }]);

      await service.dispatch('post-1', 'job-1');

      expect(publishA).toHaveBeenCalledWith(
        'decrypted',
        expect.objectContaining({ message: 'texto do A\n\n— assinatura' }),
        { connectionId: 'conn-a', userId: 'owner-1' },
      );
      expect(publishB).toHaveBeenCalledWith(
        'decrypted',
        expect.objectContaining({ message: 'oferta' }),
        { connectionId: 'conn-b', userId: 'owner-1' },
      );
      expect(prisma.salesPost.findUnique.mock.calls[0][0].select.targets.select.message).toBe(true);
    });

    describe('texto final no envio: aviso de afiliado, assinatura e limite (BR-PUB-010, BR-PUB-011)', () => {
      const LINK = 'https://sil.example/r/abc?t=t1';
      const sentText = (publish: jest.Mock) => publish.mock.calls[0][1].message as string;

      it('post com link de afiliado e sem cupom sai com o aviso', async () => {
        const publish = jest.fn().mockResolvedValue({ success: true });
        prisma.salesPost.findUnique.mockResolvedValue(
          post([target('c-1', 'TELEGRAM')], 'SCHEDULED', {
            affiliateLinkId: 'link-1',
            message: `Fone X\n👉 ${LINK}`,
          }),
        );
        publishers({ TELEGRAM: publish });
        prisma.salesPostTarget.findMany.mockResolvedValue([{ status: 'SENT' }]);

        await service.dispatch('post-1', 'job-1');

        expect(sentText(publish)).toBe(`Fone X\n👉 ${LINK}\n\n(link de afiliado)`);
      });

      it('post sem link de afiliado (texto livre) não leva aviso: seria falso', async () => {
        const publish = jest.fn().mockResolvedValue({ success: true });
        prisma.salesPost.findUnique.mockResolvedValue(post([target('c-1', 'TELEGRAM')]));
        publishers({ TELEGRAM: publish });
        prisma.salesPostTarget.findMany.mockResolvedValue([{ status: 'SENT' }]);

        await service.dispatch('post-1', 'job-1');

        expect(sentText(publish)).toBe('oferta');
      });

      it('rascunho aprovado (texto cru, sem texto por alvo): recebe aviso e a assinatura do canal', async () => {
        const publish = jest.fn().mockResolvedValue({ success: true });
        signatures.resolveForTarget.mockResolvedValue('Siga @loja');
        prisma.salesPost.findUnique.mockResolvedValue(
          post([{ ...target('c-1', 'DISCORD'), message: null }], 'SCHEDULED', {
            affiliateLinkId: 'link-1',
            message: `Fone X\n👉 ${LINK}`,
          }),
        );
        publishers({ DISCORD: publish });
        prisma.salesPostTarget.findMany.mockResolvedValue([{ status: 'SENT' }]);

        await service.dispatch('post-1', 'job-1');

        expect(sentText(publish)).toBe(`Fone X\n👉 ${LINK}\n\n(link de afiliado)\n\nSiga @loja`);
        // A assinatura é do dono do post e do canal do alvo, nunca de outro usuário.
        expect(signatures.resolveForTarget).toHaveBeenCalledWith('owner-1', {
          connectionId: 'c-1',
          platform: 'DISCORD',
        });
      });

      it('texto já composto pelo composer passa sem duplicar assinatura nem aviso', async () => {
        const publish = jest.fn().mockResolvedValue({ success: true });
        signatures.resolveForTarget.mockResolvedValue('Siga @loja');
        const composed = `Fone X\n👉 ${LINK}\n\n(link de afiliado)\n\nSiga @loja`;
        prisma.salesPost.findUnique.mockResolvedValue(
          post([{ ...target('c-1', 'TELEGRAM'), message: composed }], 'SCHEDULED', {
            affiliateLinkId: 'link-1',
          }),
        );
        publishers({ TELEGRAM: publish });
        prisma.salesPostTarget.findMany.mockResolvedValue([{ status: 'SENT' }]);

        await service.dispatch('post-1', 'job-1');

        expect(sentText(publish)).toBe(composed);
      });

      it('texto acima do limite do canal: o corpo é encurtado, link, aviso e assinatura ficam inteiros', async () => {
        const publish = jest.fn().mockResolvedValue({ success: true });
        signatures.resolveForTarget.mockResolvedValue('Siga @loja');
        prisma.salesPost.findUnique.mockResolvedValue(
          post([{ ...target('c-1', 'X'), message: null }], 'SCHEDULED', {
            affiliateLinkId: 'link-1',
            message: `${'descrição longa '.repeat(60)}\n👉 ${LINK}`,
          }),
        );
        publishers({ X: publish });
        prisma.salesPostTarget.findMany.mockResolvedValue([{ status: 'SENT' }]);

        await service.dispatch('post-1', 'job-1');

        const text = sentText(publish);
        expect(text.length).toBeLessThanOrEqual(280);
        expect(text).toContain(`👉 ${LINK}`);
        expect(text.endsWith('\n\n(link de afiliado)\n\nSiga @loja')).toBe(true);
        expect(text).toContain('…');
      });

      it('Telegram com foto usa o teto de 1024 da legenda, não o de 4096 do texto', async () => {
        const publish = jest.fn().mockResolvedValue({ success: true });
        prisma.salesPost.findUnique.mockResolvedValue(
          post([{ ...target('c-1', 'TELEGRAM'), message: null }], 'SCHEDULED', {
            affiliateLinkId: 'link-1',
            imageUrl: 'https://cdn.example/foto.jpg',
            message: `${'descrição longa '.repeat(150)}\n👉 ${LINK}`,
          }),
        );
        publishers({ TELEGRAM: publish });
        prisma.salesPostTarget.findMany.mockResolvedValue([{ status: 'SENT' }]);

        await service.dispatch('post-1', 'job-1');

        expect(sentText(publish).length).toBeLessThanOrEqual(1024);
        expect(sentText(publish)).toContain(LINK);
      });

      it('link, aviso e assinatura que não cabem no canal: alvo FAILED sem publicar nada cortado', async () => {
        const publish = jest.fn().mockResolvedValue({ success: true });
        signatures.resolveForTarget.mockResolvedValue('assinatura enorme '.repeat(30));
        prisma.salesPost.findUnique.mockResolvedValue(
          post([{ ...target('c-1', 'X'), message: null }], 'SCHEDULED', {
            affiliateLinkId: 'link-1',
            message: `Fone X\n👉 ${LINK}`,
          }),
        );
        publishers({ X: publish });
        prisma.salesPostTarget.findMany.mockResolvedValue([{ status: 'FAILED' }]);

        await service.dispatch('post-1', 'job-1');

        expect(publish).not.toHaveBeenCalled();
        expect(writtenFor('c-1').data).toMatchObject({
          status: 'FAILED',
          errorMessage: 'Texto acima do limite de caracteres do canal',
        });
      });

      it('falha ao ler a assinatura é transitória: nada é publicado e o alvo segue SCHEDULED para o retry', async () => {
        const publish = jest.fn().mockResolvedValue({ success: true });
        signatures.resolveForTarget.mockRejectedValue(new Error('db fora'));
        prisma.salesPost.findUnique.mockResolvedValue(
          post([{ ...target('c-1', 'TELEGRAM'), message: null }], 'SCHEDULED', {
            affiliateLinkId: 'link-1',
          }),
        );
        publishers({ TELEGRAM: publish });
        prisma.salesPostTarget.findMany.mockResolvedValue([{ status: 'SCHEDULED' }]);

        await expect(service.dispatch('post-1', 'job-1')).rejects.toBeInstanceOf(
          RetryableDispatchError,
        );

        expect(publish).not.toHaveBeenCalled();
        expect(writtenFor('c-1').data.status).toBe('SCHEDULED');
      });
    });

    it('grava SENT do alvo A mesmo quando o decrypt do alvo B lança', async () => {
      prisma.salesPost.findUnique.mockResolvedValue(
        post([target('conn-a', 'TELEGRAM'), target('conn-b', 'DISCORD')]),
      );
      publishers({ TELEGRAM: jest.fn().mockResolvedValue({ success: true }), DISCORD: jest.fn() });
      credentialCrypto.decrypt.mockImplementation((enc: string) => {
        if (enc === 'enc-conn-b') throw new Error('chave inválida');
        return 'decrypted';
      });
      prisma.salesPostTarget.findMany.mockResolvedValue([{ status: 'SENT' }, { status: 'FAILED' }]);

      await expect(service.dispatch('post-1', 'job-1')).resolves.toBeUndefined();

      expect(writtenFor('conn-a').data).toMatchObject({ status: 'SENT', sentAt: expect.any(Date) });
      expect(writtenFor('conn-a').where).toEqual({ salesPostId: 'post-1', connectionId: 'conn-a' });
      expect(writtenFor('conn-b').data).toMatchObject({ status: 'FAILED', sentAt: null });
      expect(prisma.salesPost.update).toHaveBeenCalledWith({
        where: { id: 'post-1' },
        data: { status: 'FAILED' },
      });
    });

    it('publish que lança vira FAILED permanente do alvo, sem lançar', async () => {
      prisma.salesPost.findUnique.mockResolvedValue(post([target('conn-a')]));
      publishers({ TELEGRAM: jest.fn().mockRejectedValue(new Error('boom')) });
      prisma.salesPostTarget.findMany.mockResolvedValue([{ status: 'FAILED' }]);

      await expect(service.dispatch('post-1', 'job-1')).resolves.toBeUndefined();

      expect(writtenFor('conn-a').data.status).toBe('FAILED');
      expect(writtenFor('conn-a').data.errorMessage).not.toContain('boom');
    });

    it('conexão desativada falha com "Canal desativado" sem publicar', async () => {
      prisma.salesPost.findUnique.mockResolvedValue(post([target('conn-a', 'TELEGRAM', false)]));
      prisma.salesPostTarget.findMany.mockResolvedValue([{ status: 'FAILED' }]);

      await service.dispatch('post-1', 'job-1');

      expect(publisherRegistry.resolve).not.toHaveBeenCalled();
      expect(writtenFor('conn-a').data).toMatchObject({
        status: 'FAILED',
        errorMessage: 'Canal desativado',
      });
    });

    it('falha permanente (401) fecha alvo e post como FAILED sem lançar e sem retry', async () => {
      const publish = jest
        .fn()
        .mockResolvedValue({ success: false, errorMessage: 'X respondeu 401' });
      prisma.salesPost.findUnique.mockResolvedValue(post([target('conn-a')]));
      publishers({ TELEGRAM: publish });
      prisma.salesPostTarget.findMany.mockResolvedValue([{ status: 'FAILED' }]);

      await expect(service.dispatch('post-1', 'job-1')).resolves.toBeUndefined();

      expect(publish).toHaveBeenCalledTimes(1);
      expect(writtenFor('conn-a').data.status).toBe('FAILED');
      expect(prisma.salesPost.update).toHaveBeenCalledWith({
        where: { id: 'post-1' },
        data: { status: 'FAILED' },
      });
    });

    it('falha transitória com tentativas restantes mantém alvo e post SCHEDULED e lança RetryableDispatchError', async () => {
      prisma.salesPost.findUnique.mockResolvedValue(
        post([target('conn-a', 'TELEGRAM'), target('conn-b', 'DISCORD')]),
      );
      publishers({
        TELEGRAM: jest.fn().mockResolvedValue({ success: true }),
        DISCORD: jest
          .fn()
          .mockResolvedValue({ success: false, retryable: true, errorMessage: 'D respondeu 503' }),
      });
      prisma.salesPostTarget.findMany.mockResolvedValue([
        { status: 'SENT' },
        { status: 'SCHEDULED' },
      ]);

      await expect(service.dispatch('post-1', 'job-1', false)).rejects.toBeInstanceOf(
        RetryableDispatchError,
      );

      expect(writtenFor('conn-a').data.status).toBe('SENT');
      expect(writtenFor('conn-b').data).toMatchObject({
        status: 'SCHEDULED',
        errorMessage: 'D respondeu 503',
      });
      expect(prisma.salesPost.update).not.toHaveBeenCalled();
    });

    it('o retry publica só no alvo pendente (o SENT não volta na consulta) e recupera o post', async () => {
      const publish = jest.fn().mockResolvedValue({ success: true });
      prisma.salesPost.findUnique.mockResolvedValue(post([target('conn-b', 'DISCORD')]));
      publishers({ DISCORD: publish });
      prisma.salesPostTarget.findMany.mockResolvedValue([{ status: 'SENT' }, { status: 'SENT' }]);

      await expect(service.dispatch('post-1', 'job-1', false)).resolves.toBeUndefined();

      expect(publish).toHaveBeenCalledTimes(1);
      expect(writtenFor('conn-b').data.status).toBe('SENT');
      expect(prisma.salesPost.update).toHaveBeenCalledWith({
        where: { id: 'post-1' },
        data: { status: 'SENT' },
      });
    });

    it('última tentativa: alvo transitório vira FAILED, post fecha FAILED e lança RetryableDispatchError', async () => {
      prisma.salesPost.findUnique.mockResolvedValue(post([target('conn-b', 'DISCORD')]));
      publishers({
        DISCORD: jest.fn().mockResolvedValue({ success: false, retryable: true }),
      });
      prisma.salesPostTarget.findMany.mockResolvedValue([{ status: 'SENT' }, { status: 'FAILED' }]);

      await expect(service.dispatch('post-1', 'job-1', true)).rejects.toBeInstanceOf(
        RetryableDispatchError,
      );

      expect(writtenFor('conn-b').data.status).toBe('FAILED');
      expect(prisma.salesPost.update).toHaveBeenCalledWith({
        where: { id: 'post-1' },
        data: { status: 'FAILED' },
      });
    });

    it('não consulta limites de plano (continuam em PlanAccessService)', async () => {
      prisma.salesPost.findUnique.mockResolvedValue(post([]));
      prisma.salesPostTarget.findMany.mockResolvedValue([{ status: 'SENT' }]);

      await service.dispatch('post-1', 'job-1');

      expect(planAccess.assertCanPublish).not.toHaveBeenCalled();
      expect(planAccess.assertUserActive).not.toHaveBeenCalled();
    });

    it.each(['CANCELED', 'SENT', 'FAILED', 'DRAFT'])(
      'post %s: não publica, não consulta alvos e não grava nada (#67)',
      async (status) => {
        prisma.salesPost.findUnique.mockResolvedValue(post([target('conn-1')], status));
        publishers({ TELEGRAM: jest.fn().mockResolvedValue({ success: true }) });

        await expect(service.dispatch('post-1', 'job-1')).resolves.toBeUndefined();

        expect(publisherRegistry.resolve).not.toHaveBeenCalled();
        expect(prisma.salesPostTarget.findMany).not.toHaveBeenCalled();
        expect(prisma.salesPostTarget.updateMany).not.toHaveBeenCalled();
        expect(prisma.salesPost.update).not.toHaveBeenCalled();
      },
    );

    it('não chama nenhum publisher quando o post já não existe mais (removido nesse meio-tempo)', async () => {
      prisma.salesPost.findUnique.mockResolvedValue(null);

      await service.dispatch('post-1', 'job-1');

      expect(publisherRegistry.resolve).not.toHaveBeenCalled();
      expect(prisma.salesPost.update).not.toHaveBeenCalled();
    });

    describe('envio assistido (#176)', () => {
      const assistedResult = { success: true, assisted: true };

      it('destino assistido fica ASSISTED, não SENT, sem sentAt; o post só assistido fica ASSISTED', async () => {
        const publish = jest.fn().mockResolvedValue(assistedResult);
        prisma.salesPost.findUnique.mockResolvedValue(
          post([target('conn-w', 'WHATSAPP_ASSISTED')]),
        );
        publishers({ WHATSAPP_ASSISTED: publish });
        prisma.salesPostTarget.findMany.mockResolvedValue([{ status: 'ASSISTED' }]);

        await expect(service.dispatch('post-1', 'job-1')).resolves.toBeUndefined();

        expect(writtenFor('conn-w').data).toMatchObject({
          status: 'ASSISTED',
          sentAt: null,
          claimedAt: null,
        });
        expect(prisma.salesPost.updateMany).toHaveBeenCalledWith({
          where: { id: 'post-1', status: 'SCHEDULED' },
          data: { status: 'ASSISTED' },
        });
        expect(prisma.salesPost.update).not.toHaveBeenCalled();
      });

      it('post misto (Telegram ok + assistido): Telegram SENT, assistido ASSISTED, post ASSISTED', async () => {
        prisma.salesPost.findUnique.mockResolvedValue(
          post([target('conn-t', 'TELEGRAM'), target('conn-w', 'WHATSAPP_ASSISTED')]),
        );
        publishers({
          TELEGRAM: jest.fn().mockResolvedValue({ success: true }),
          WHATSAPP_ASSISTED: jest.fn().mockResolvedValue(assistedResult),
        });
        prisma.salesPostTarget.findMany.mockResolvedValue([
          { status: 'SENT' },
          { status: 'ASSISTED' },
        ]);

        await service.dispatch('post-1', 'job-1');

        expect(writtenFor('conn-t').data.status).toBe('SENT');
        expect(writtenFor('conn-w').data.status).toBe('ASSISTED');
        expect(prisma.salesPost.updateMany).toHaveBeenCalledWith(
          expect.objectContaining({ data: { status: 'ASSISTED' } }),
        );
      });

      it('assistido + Telegram que falhou: o post fica ASSISTED até o dono confirmar', async () => {
        prisma.salesPost.findUnique.mockResolvedValue(
          post([target('conn-t', 'TELEGRAM'), target('conn-w', 'WHATSAPP_ASSISTED')]),
        );
        publishers({
          TELEGRAM: jest
            .fn()
            .mockResolvedValue({ success: false, errorMessage: 'X respondeu 401' }),
          WHATSAPP_ASSISTED: jest.fn().mockResolvedValue(assistedResult),
        });
        prisma.salesPostTarget.findMany.mockResolvedValue([
          { status: 'FAILED' },
          { status: 'ASSISTED' },
        ]);

        await service.dispatch('post-1', 'job-1');

        expect(prisma.salesPost.updateMany).toHaveBeenCalledWith(
          expect.objectContaining({ data: { status: 'ASSISTED' } }),
        );
      });

      it('com outro alvo ainda SCHEDULED (retry) o post continua SCHEDULED, mesmo com um assistido', async () => {
        prisma.salesPost.findUnique.mockResolvedValue(
          post([target('conn-t', 'TELEGRAM'), target('conn-w', 'WHATSAPP_ASSISTED')]),
        );
        publishers({
          TELEGRAM: jest.fn().mockResolvedValue({ success: false, retryable: true }),
          WHATSAPP_ASSISTED: jest.fn().mockResolvedValue(assistedResult),
        });
        prisma.salesPostTarget.findMany.mockResolvedValue([
          { status: 'SCHEDULED' },
          { status: 'ASSISTED' },
        ]);

        await expect(service.dispatch('post-1', 'job-1')).rejects.toBeInstanceOf(
          RetryableDispatchError,
        );

        expect(prisma.salesPost.updateMany).not.toHaveBeenCalled();
        expect(prisma.salesPost.update).not.toHaveBeenCalled();
      });

      it('não chama publisher externo: a credencial `{}` descriptografada chega ao publisher assistido', async () => {
        credentialCrypto.decrypt.mockReturnValue('{}');
        const publish = jest.fn().mockResolvedValue(assistedResult);
        prisma.salesPost.findUnique.mockResolvedValue(
          post([{ ...target('conn-w', 'WHATSAPP_ASSISTED'), message: 'texto do destino' }]),
        );
        publishers({ WHATSAPP_ASSISTED: publish, TELEGRAM: jest.fn() });
        prisma.salesPostTarget.findMany.mockResolvedValue([{ status: 'ASSISTED' }]);

        await service.dispatch('post-1', 'job-1');

        expect(publish).toHaveBeenCalledWith(
          '{}',
          expect.objectContaining({ message: 'texto do destino' }),
          { connectionId: 'conn-w', userId: 'owner-1' },
        );
        expect(publisherRegistry.resolve).toHaveBeenCalledWith('WHATSAPP_ASSISTED');
      });

      it('repassa ao publisher a coluna viaPlatformBot da conexão (BR-CHAN-019)', async () => {
        const publish = jest.fn().mockResolvedValue({ success: true });
        const t = target('conn-t', 'TELEGRAM');
        prisma.salesPost.findUnique.mockResolvedValue(
          post([{ ...t, connection: { ...t.connection, viaPlatformBot: true } }]),
        );
        publishers({ TELEGRAM: publish });
        prisma.salesPostTarget.findMany.mockResolvedValue([{ status: 'SENT' }]);

        await service.dispatch('post-1', 'job-1');

        expect(publish).toHaveBeenCalledWith('decrypted', expect.anything(), {
          connectionId: 'conn-t',
          userId: 'owner-1',
          viaPlatformBot: true,
        });
      });

      it('sem destino assistido o comportamento não muda: SENT e post SENT via update', async () => {
        prisma.salesPost.findUnique.mockResolvedValue(post([target('conn-t', 'TELEGRAM')]));
        publishers({ TELEGRAM: jest.fn().mockResolvedValue({ success: true }) });
        prisma.salesPostTarget.findMany.mockResolvedValue([{ status: 'SENT' }]);

        await service.dispatch('post-1', 'job-1');

        expect(writtenFor('conn-t').data.status).toBe('SENT');
        expect(prisma.salesPost.update).toHaveBeenCalledWith({
          where: { id: 'post-1' },
          data: { status: 'SENT' },
        });
        expect(prisma.salesPost.updateMany).not.toHaveBeenCalled();
      });

      it('post ASSISTED nunca é reprocessado: nenhum claim, publisher ou escrita', async () => {
        prisma.salesPost.findUnique.mockResolvedValue(
          post([target('conn-w', 'WHATSAPP_ASSISTED')], 'ASSISTED'),
        );

        await service.dispatch('post-1', 'job-1');

        expect(prisma.salesPostTarget.updateMany).not.toHaveBeenCalled();
        expect(publisherRegistry.resolve).not.toHaveBeenCalled();
        expect(prisma.salesPost.update).not.toHaveBeenCalled();
        expect(prisma.salesPost.updateMany).not.toHaveBeenCalled();
      });

      it('só alvos SCHEDULED são lidos: um destino ASSISTED não é reivindicado nem reenviado', async () => {
        prisma.salesPost.findUnique.mockResolvedValue(post([]));
        prisma.salesPostTarget.findMany.mockResolvedValue([{ status: 'ASSISTED' }]);

        await service.dispatch('post-1', 'job-1');

        expect(prisma.salesPost.findUnique.mock.calls[0][0].select.targets.where).toEqual({
          status: 'SCHEDULED',
        });
        expect(prisma.salesPostTarget.updateMany).not.toHaveBeenCalled();
      });

      it('plataforma assistida fora do plano: o alvo falha sem publicar (barreira do dispatch)', async () => {
        planAccess.getEnabledPlatforms.mockResolvedValue(new Set(['TELEGRAM']));
        const publish = jest.fn();
        prisma.salesPost.findUnique.mockResolvedValue(
          post([target('conn-w', 'WHATSAPP_ASSISTED')]),
        );
        publishers({ WHATSAPP_ASSISTED: publish });
        prisma.salesPostTarget.findMany.mockResolvedValue([{ status: 'FAILED' }]);

        await service.dispatch('post-1', 'job-1');

        expect(publish).not.toHaveBeenCalled();
        expect(writtenFor('conn-w').data.status).toBe('FAILED');
      });
    });

    describe('claim por alvo e lotes (#67, #71)', () => {
      it('dois dispatch do mesmo post: o alvo já reivindicado por outra execução não é publicado de novo', async () => {
        prisma.salesPost.findUnique.mockResolvedValue(post([target('conn-a'), target('conn-b')]));
        publishers({ TELEGRAM: jest.fn().mockResolvedValue({ success: true }) });
        // conn-a livre (claim concede); conn-b já reivindicado por outra execução (count 0).
        prisma.salesPostTarget.updateMany.mockImplementation(({ where }) =>
          Promise.resolve({ count: where.id === 'target-conn-b' ? 0 : 1 }),
        );
        prisma.salesPostTarget.findMany.mockResolvedValue([
          { status: 'SENT' },
          { status: 'SCHEDULED' },
        ]);

        await service.dispatch('post-1', 'job-1');

        expect(publisherRegistry.resolve).toHaveBeenCalledTimes(1);
        expect(writtenFor('conn-b')).toBeUndefined();
        // conn-b segue SCHEDULED (a outra execução é a dona): o post não é fechado por esta execução.
        expect(prisma.salesPost.update).not.toHaveBeenCalled();
      });

      it('todos os alvos já reivindicados: não publica, não grava e não lança', async () => {
        prisma.salesPost.findUnique.mockResolvedValue(post([target('conn-a')]));
        prisma.salesPostTarget.updateMany.mockResolvedValue({ count: 0 });
        prisma.salesPostTarget.findMany.mockResolvedValue([{ status: 'SCHEDULED' }]);

        await expect(service.dispatch('post-1', 'job-1')).resolves.toBeUndefined();

        expect(publisherRegistry.resolve).not.toHaveBeenCalled();
        expect(prisma.salesPost.update).not.toHaveBeenCalled();
      });

      it('o claim exige status SCHEDULED e claimedAt nulo ou expirado, e grava claimedAt', async () => {
        prisma.salesPost.findUnique.mockResolvedValue(post([target('conn-a')]));
        publishers({ TELEGRAM: jest.fn().mockResolvedValue({ success: true }) });
        prisma.salesPostTarget.findMany.mockResolvedValue([{ status: 'SENT' }]);

        await service.dispatch('post-1', 'job-1');

        const claimCall = claimCallFor('target-conn-a');
        expect(claimCall.where).toMatchObject({
          id: 'target-conn-a',
          status: 'SCHEDULED',
          OR: [{ claimedAt: null }, { claimedAt: { lt: expect.any(Date) } }],
        });
        expect(claimCall.data.claimedAt).toBeInstanceOf(Date);
      });

      it('o corte de expiração do claim é de 5 minutos', async () => {
        prisma.salesPost.findUnique.mockResolvedValue(post([target('conn-a')]));
        publishers({ TELEGRAM: jest.fn().mockResolvedValue({ success: true }) });
        prisma.salesPostTarget.findMany.mockResolvedValue([{ status: 'SENT' }]);

        await service.dispatch('post-1', 'job-1');

        const { where, data } = claimCallFor('target-conn-a');
        const cutoff: Date = where.OR[1].claimedAt.lt;
        expect(data.claimedAt.getTime() - cutoff.getTime()).toBe(5 * 60 * 1000);
      });

      it('ao gravar o resultado (sucesso, falha ou retentativa) solta o claim', async () => {
        prisma.salesPost.findUnique.mockResolvedValue(
          post([target('c-ok'), target('c-bad', 'DISCORD'), target('c-retry', 'LINE')]),
        );
        publishers({
          TELEGRAM: jest.fn().mockResolvedValue({ success: true }),
          DISCORD: jest.fn().mockResolvedValue({ success: false, errorMessage: 'X' }),
          LINE: jest.fn().mockResolvedValue({ success: false, retryable: true }),
        });
        prisma.salesPostTarget.findMany.mockResolvedValue([{ status: 'SCHEDULED' }]);

        await expect(service.dispatch('post-1', 'job-1')).rejects.toBeInstanceOf(
          RetryableDispatchError,
        );

        expect(writtenFor('c-ok').data).toMatchObject({ status: 'SENT', claimedAt: null });
        expect(writtenFor('c-bad').data).toMatchObject({ status: 'FAILED', claimedAt: null });
        expect(writtenFor('c-retry').data).toMatchObject({ status: 'SCHEDULED', claimedAt: null });
      });

      it('post com mais alvos que o lote: publish roda em ondas de 5, nunca tudo de uma vez', async () => {
        const connectionIds = Array.from({ length: 7 }, (_, i) => `conn-${i}`);
        prisma.salesPost.findUnique.mockResolvedValue(post(connectionIds.map((id) => target(id))));
        prisma.salesPostTarget.findMany.mockResolvedValue(
          connectionIds.map(() => ({ status: 'SENT' })),
        );

        let inFlight = 0;
        let maxInFlight = 0;
        const resolvers: Array<() => void> = [];
        const publish = jest.fn().mockImplementation(
          () =>
            new Promise((resolve) => {
              inFlight += 1;
              maxInFlight = Math.max(maxInFlight, inFlight);
              resolvers.push(() => {
                inFlight -= 1;
                resolve({ success: true });
              });
            }),
        );
        publishers({ TELEGRAM: publish });
        const flush = () => new Promise<void>((resolve) => setImmediate(resolve));

        const done = service.dispatch('post-1', 'job-1');

        await flush();
        expect(publish).toHaveBeenCalledTimes(5);
        expect(maxInFlight).toBeLessThanOrEqual(5);

        resolvers.splice(0).forEach((resolve) => resolve());
        await flush();
        expect(publish).toHaveBeenCalledTimes(7);

        resolvers.splice(0).forEach((resolve) => resolve());
        await done;

        for (const id of connectionIds) {
          expect(writtenFor(id).data).toMatchObject({ status: 'SENT' });
        }
      });
    });
  });
  describe('scheduleDraft / cancelScheduled (chat)', () => {
    const future = () => new Date(Date.now() + 2 * 60 * 60 * 1000);
    const draft = {
      id: 'post-1',
      message: 'oferta',
      status: 'DRAFT',
      scheduledAt: null,
      affiliateLinkId: null,
      targets: [{ connectionId: 'conn-1', message: null }],
    };
    const mockOwnedDraft = () => {
      prisma.salesPost.findFirst.mockResolvedValue(draft);
      prisma.socialConnection.findMany.mockResolvedValue([{ id: 'conn-1', platform: 'TELEGRAM' }]);
    };

    it('rascunho de IA agendado: confere a repetição no horário do envio (BR-USER-010)', async () => {
      prisma.salesPost.findFirst.mockResolvedValue({
        ...draft,
        apiKeyId: 'key-1',
        affiliateLinkId: 'link-1',
      });
      prisma.socialConnection.findMany.mockResolvedValue([{ id: 'conn-1', platform: 'TELEGRAM' }]);
      prisma.affiliateLink.findFirst.mockResolvedValue({ id: 'link-1' });
      publishGuard.assertNoDuplicate.mockRejectedValueOnce(new ConflictException('DUPLICATE_POST'));
      const at = future();

      await expect(service.scheduleDraft('user-1', 'post-1', at)).rejects.toThrow(
        ConflictException,
      );
      expect(publishGuard.assertNoDuplicate).toHaveBeenCalledWith(
        prisma,
        expect.objectContaining({ affiliateLinkId: 'link-1', now: at }),
      );
    });

    it('agenda: CAS em DRAFT, persiste scheduledAt, avalia cadência/teto no horário e enfileira com runAt', async () => {
      mockOwnedDraft();
      const at = future();

      const result = await service.scheduleDraft('user-1', 'post-1', at);

      expect(result).toEqual({ id: 'post-1', status: 'SCHEDULED', scheduledAt: at });
      expect(prisma.salesPost.updateMany).toHaveBeenCalledWith({
        where: { id: 'post-1', userId: 'user-1', status: 'DRAFT' },
        data: { status: 'SCHEDULED', scheduledAt: at },
      });
      expect(publishGuard.assertCadence).toHaveBeenCalledWith(
        prisma,
        expect.objectContaining({ when: at, userId: 'user-1' }),
      );
      expect(publishGuard.assertDailyCap).toHaveBeenCalledWith(
        prisma,
        expect.objectContaining({ when: at }),
      );
      expect(planAccess.assertCanUsePlatforms).toHaveBeenCalledWith('user-1', ['TELEGRAM']);
      expect(dispatchQueue.enqueue).toHaveBeenCalledWith('post-1', at);
    });

    it('cadência ou teto diário estourado em scheduledAt: 429 e nada é gravado nem enfileirado', async () => {
      mockOwnedDraft();
      publishGuard.assertCadence.mockRejectedValue(
        new HttpException({ code: 'CADENCE_TOO_SOON' }, HttpStatus.TOO_MANY_REQUESTS),
      );
      await expect(service.scheduleDraft('user-1', 'post-1', future())).rejects.toThrow(
        HttpException,
      );
      publishGuard.assertCadence.mockResolvedValue(undefined);
      publishGuard.assertDailyCap.mockRejectedValue(
        new HttpException({ code: 'DAILY_CAP_REACHED' }, HttpStatus.TOO_MANY_REQUESTS),
      );
      await expect(service.scheduleDraft('user-1', 'post-1', future())).rejects.toThrow(
        HttpException,
      );

      expect(prisma.salesPost.updateMany).not.toHaveBeenCalled();
      expect(dispatchQueue.enqueue).not.toHaveBeenCalled();
    });

    it('post de outro usuário (ou inexistente): 404', async () => {
      prisma.salesPost.findFirst.mockResolvedValue(null);

      await expect(service.scheduleDraft('user-2', 'post-1', future())).rejects.toThrow(
        NotFoundException,
      );
      expect(prisma.salesPost.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: 'post-1', userId: 'user-2' } }),
      );
      expect(dispatchQueue.enqueue).not.toHaveBeenCalled();
    });

    it('post fora de DRAFT (ou horário diferente): 409 SALES_POST_NOT_DRAFT', async () => {
      prisma.salesPost.findFirst.mockResolvedValue({
        ...draft,
        status: 'SCHEDULED',
        scheduledAt: new Date(Date.now() + 5 * 60 * 60 * 1000),
      });

      await expect(service.scheduleDraft('user-1', 'post-1', future())).rejects.toMatchObject({
        status: 409,
        response: expect.objectContaining({ code: 'SALES_POST_NOT_DRAFT' }),
      });
      expect(dispatchQueue.enqueue).not.toHaveBeenCalled();
    });

    it('perder a corrida do CAS: 409 e nada enfileirado', async () => {
      mockOwnedDraft();
      prisma.salesPost.updateMany.mockResolvedValue({ count: 0 });

      await expect(service.scheduleDraft('user-1', 'post-1', future())).rejects.toBeInstanceOf(
        ConflictException,
      );
      expect(dispatchQueue.enqueue).not.toHaveBeenCalled();
    });

    it('horário fora de 1 min a 30 dias: 400', async () => {
      mockOwnedDraft();
      await expect(
        service.scheduleDraft('user-1', 'post-1', new Date(Date.now() + 10_000)),
      ).rejects.toThrow('scheduledAt deve estar entre');
    });

    it('chamada dupla = um enfileiramento (replay com o mesmo scheduledAt devolve sucesso)', async () => {
      mockOwnedDraft();
      const at = future();
      await service.scheduleDraft('user-1', 'post-1', at);
      prisma.salesPost.findFirst.mockResolvedValue({
        ...draft,
        status: 'SCHEDULED',
        scheduledAt: new Date(at.getTime()),
      });

      const again = await service.scheduleDraft('user-1', 'post-1', at);

      expect(again).toEqual({ id: 'post-1', status: 'SCHEDULED', scheduledAt: at });
      // O replay repõe o job (a fila mantém o existente: dedupe por jobId) e não regrava o post.
      expect(dispatchQueue.enqueue).toHaveBeenCalledTimes(2);
      expect(dispatchQueue.enqueue).toHaveBeenLastCalledWith('post-1', at);
      expect(prisma.salesPost.updateMany).toHaveBeenCalledTimes(1);
    });

    it('commitRef: grava a identidade no mesmo CAS, valida o teto também nas reservas posteriores', async () => {
      mockOwnedDraft();
      const at = future();
      await service.scheduleDraft('user-1', 'post-1', at, 'chat-action:a1');
      expect(prisma.salesPost.updateMany).toHaveBeenCalledWith({
        where: { id: 'post-1', userId: 'user-1', status: 'DRAFT' },
        data: { status: 'SCHEDULED', scheduledAt: at, idempotencyKey: 'chat-action:a1' },
      });
      expect(publishGuard.assertDailyCap).toHaveBeenCalledWith(
        prisma,
        expect.objectContaining({ includeLater: true }),
      );
    });

    it('commitRef: post agendado por OUTRA identidade no mesmo horário é 409, não sucesso', async () => {
      const at = future();
      prisma.salesPost.findFirst.mockResolvedValue({
        ...draft,
        status: 'SCHEDULED',
        scheduledAt: at,
        idempotencyKey: 'chat-action:a1',
      });
      await expect(
        service.scheduleDraft('user-1', 'post-1', at, 'chat-action:a2'),
      ).rejects.toMatchObject({ response: { code: 'SALES_POST_NOT_DRAFT' } });
      expect(dispatchQueue.enqueue).not.toHaveBeenCalled();
      // A própria identidade repete com sucesso.
      await expect(
        service.scheduleDraft('user-1', 'post-1', at, 'chat-action:a1'),
      ).resolves.toMatchObject({ status: 'SCHEDULED' });
    });

    describe('cancelScheduled', () => {
      const scheduled = () => ({
        id: 'post-1',
        status: 'SCHEDULED',
        scheduledAt: new Date(Date.now() + 10 * 60 * 1000),
      });
      let dq: { enqueue: jest.Mock; remove: jest.Mock };
      beforeEach(() => {
        dq = Object.assign(dispatchQueue, { remove: jest.fn().mockResolvedValue(true) });
      });

      it('antes do despacho: CAS, alvos CANCELED, AuditLog e job removido', async () => {
        prisma.salesPost.findFirst.mockResolvedValue(scheduled());

        const result = await service.cancelScheduled('user-1', 'post-1');

        expect(result.status).toBe('CANCELED');
        const where = prisma.salesPost.updateMany.mock.calls[0][0].where;
        expect(where).toMatchObject({ id: 'post-1', userId: 'user-1', status: 'SCHEDULED' });
        expect(where.targets.none.OR).toEqual(
          expect.arrayContaining([{ claimedAt: { not: null } }, { sentAt: { not: null } }]),
        );
        expect(prisma.salesPostTarget.updateMany).toHaveBeenCalledWith({
          where: { salesPostId: 'post-1', status: 'SCHEDULED' },
          data: { status: 'CANCELED' },
        });
        expect(prisma.auditLog.create).toHaveBeenCalledWith({
          data: expect.objectContaining({ action: 'SALES_POST_CANCELED', entityId: 'post-1' }),
        });
        expect(dq.remove).toHaveBeenCalledWith('post-1');
      });

      it('alvo já reivindicado/enviado (CAS count 0): 409 SALES_POST_NOT_CANCELABLE, job intacto', async () => {
        prisma.salesPost.findFirst.mockResolvedValue(scheduled());
        prisma.salesPost.updateMany.mockResolvedValue({ count: 0 });

        await expect(service.cancelScheduled('user-1', 'post-1')).rejects.toMatchObject({
          status: 409,
          response: expect.objectContaining({ code: 'SALES_POST_NOT_CANCELABLE' }),
        });
        expect(dq.remove).not.toHaveBeenCalled();
      });

      it('faltando menos de 60 s: 409 SALES_POST_CANCEL_TOO_LATE', async () => {
        prisma.salesPost.findFirst.mockResolvedValue({
          ...scheduled(),
          scheduledAt: new Date(Date.now() + 30_000),
        });

        await expect(service.cancelScheduled('user-1', 'post-1')).rejects.toMatchObject({
          status: 409,
          response: expect.objectContaining({ code: 'SALES_POST_CANCEL_TOO_LATE' }),
        });
        expect(prisma.salesPost.updateMany).not.toHaveBeenCalled();
      });

      it('post já enviado: 409; de outro usuário: 404', async () => {
        prisma.salesPost.findFirst.mockResolvedValueOnce({ ...scheduled(), status: 'SENT' });
        await expect(service.cancelScheduled('user-1', 'post-1')).rejects.toBeInstanceOf(Error);
        prisma.salesPost.findFirst.mockResolvedValueOnce(null);
        await expect(service.cancelScheduled('user-2', 'post-1')).rejects.toThrow(
          NotFoundException,
        );
        expect(dq.remove).not.toHaveBeenCalled();
      });
    });
  });
});
