import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { CredentialCryptoService } from '../shared/crypto/credential-crypto.service';
import { PlanAccessService } from '../shared/plan-access/plan-access.service';
import { PrismaService } from '../shared/prisma/prisma.service';
import { PublisherRegistryService } from './publishers/publisher-registry.service';
import { SalesPostDispatchQueueService } from './queue/sales-post-dispatch-queue.service';
import { SalesPostsService } from './sales-posts.service';

interface PrismaMock {
  socialConnection: { findMany: jest.Mock };
  affiliateLink: { findFirst: jest.Mock };
  salesPost: {
    create: jest.Mock;
    findFirst: jest.Mock;
    findUnique: jest.Mock;
    update: jest.Mock;
    updateMany: jest.Mock;
  };
  salesPostTarget: { findMany: jest.Mock; updateMany: jest.Mock };
  $transaction: jest.Mock;
}

describe('SalesPostsService', () => {
  let service: SalesPostsService;
  let prisma: PrismaMock;
  let planAccess: {
    assertUserActive: jest.Mock;
    assertCanPublish: jest.Mock;
    hasApiAccess: jest.Mock;
  };
  let dispatchQueue: { enqueue: jest.Mock };
  let publisherRegistry: { resolve: jest.Mock };
  let credentialCrypto: { decrypt: jest.Mock };

  beforeEach(async () => {
    prisma = {
      socialConnection: { findMany: jest.fn() },
      affiliateLink: { findFirst: jest.fn() },
      salesPost: {
        create: jest.fn(),
        findFirst: jest.fn(),
        findUnique: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn(),
      },
      salesPostTarget: { findMany: jest.fn(), updateMany: jest.fn() },
      $transaction: jest.fn().mockResolvedValue([{ count: 1 }]),
    };
    planAccess = {
      assertUserActive: jest.fn().mockResolvedValue(undefined),
      assertCanPublish: jest.fn().mockResolvedValue(undefined),
      hasApiAccess: jest.fn().mockResolvedValue(true),
    };
    dispatchQueue = { enqueue: jest.fn().mockResolvedValue(undefined) };
    publisherRegistry = { resolve: jest.fn() };
    credentialCrypto = { decrypt: jest.fn().mockReturnValue('decrypted') };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SalesPostsService,
        { provide: PrismaService, useValue: prisma },
        { provide: PlanAccessService, useValue: planAccess },
        { provide: PublisherRegistryService, useValue: publisherRegistry },
        { provide: CredentialCryptoService, useValue: credentialCrypto },
        { provide: SalesPostDispatchQueueService, useValue: dispatchQueue },
      ],
    }).compile();

    service = module.get<SalesPostsService>(SalesPostsService);
  });

  describe('create (ownership do affiliateLinkId)', () => {
    it('lança ForbiddenException quando o limite mensal de publicações do plano foi atingido', async () => {
      planAccess.assertCanPublish.mockRejectedValue(
        new ForbiddenException('Limite de 500 publicações por mês do seu plano atingido'),
      );

      await expect(
        service.create('user-1', { message: 'oferta', connectionIds: ['conn-1'] }),
      ).rejects.toThrow(ForbiddenException);

      expect(prisma.salesPost.create).not.toHaveBeenCalled();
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
      prisma.salesPost.findFirst.mockResolvedValue({ id: 'post-1' });

      await service.create('user-1', {
        message: 'oferta',
        connectionIds: ['conn-1'],
        affiliateLinkId: 'link-1',
      });

      expect(dispatchQueue.enqueue).toHaveBeenCalledWith('post-1');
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

    it('rejeita quando um canal foi desativado/desconectado após o rascunho ter sido criado', async () => {
      prisma.salesPost.findFirst.mockResolvedValue(draft);
      // só uma das duas conexões do post ainda está ativa e pertence ao usuário
      prisma.socialConnection.findMany.mockResolvedValue([{ id: 'conn-1' }]);

      await expect(service.approve('user-1', 'post-1')).rejects.toThrow(ForbiddenException);

      expect(dispatchQueue.enqueue).not.toHaveBeenCalled();
    });

    it('enfileira o dispatch quando todos os canais continuam ativos e do usuário', async () => {
      prisma.salesPost.findFirst
        .mockResolvedValueOnce(draft)
        .mockResolvedValueOnce({ id: 'post-1' });
      prisma.socialConnection.findMany.mockResolvedValue([{ id: 'conn-1' }, { id: 'conn-2' }]);

      await service.approve('user-1', 'post-1');

      expect(prisma.salesPost.updateMany).toHaveBeenCalledWith({
        where: { id: 'post-1', userId: 'user-1' },
        data: { status: 'SCHEDULED' },
      });
      expect(dispatchQueue.enqueue).toHaveBeenCalledWith('post-1');
    });

    it('lança NotFoundException se a escrita escopada não afetar nenhuma linha (dono mudou nesse meio-tempo)', async () => {
      prisma.salesPost.findFirst.mockResolvedValueOnce(draft);
      prisma.socialConnection.findMany.mockResolvedValue([{ id: 'conn-1' }, { id: 'conn-2' }]);
      prisma.$transaction.mockResolvedValueOnce([{ count: 0 }]);

      await expect(service.approve('user-1', 'post-1')).rejects.toThrow(NotFoundException);
      expect(dispatchQueue.enqueue).not.toHaveBeenCalled();
    });
  });

  describe('dispatch (idempotência)', () => {
    it('só publica nos alvos que ainda não foram SENT, e recalcula o status final a partir do banco', async () => {
      prisma.salesPost.findUnique.mockResolvedValue({
        status: 'FAILED',
        message: 'oferta',
        imageUrl: null,
        // um retry só reenvia pro alvo que falhou antes; o já SENT nem aparece aqui
        targets: [
          {
            connectionId: 'conn-2',
            connection: { platform: 'TELEGRAM', credential: 'enc', isActive: true },
          },
        ],
      });
      const publisher = { publish: jest.fn().mockResolvedValue({ success: true }) };
      publisherRegistry.resolve.mockReturnValue(publisher);
      prisma.salesPostTarget.findMany.mockResolvedValue([{ status: 'SENT' }, { status: 'SENT' }]);

      await service.dispatch('post-1', 'job-1');

      expect(publisher.publish).toHaveBeenCalledTimes(1);
      expect(prisma.salesPost.update).toHaveBeenCalledWith({
        where: { id: 'post-1' },
        data: { status: 'SENT' },
      });
    });

    it('rejeita e não grava quando o post já está num estado final e o cálculo resultaria numa transição inválida', async () => {
      prisma.salesPost.findUnique.mockResolvedValue({
        status: 'SENT',
        message: 'oferta',
        imageUrl: null,
        targets: [
          {
            connectionId: 'conn-2',
            connection: { platform: 'TELEGRAM', credential: 'enc', isActive: true },
          },
        ],
      });
      const publisher = { publish: jest.fn().mockResolvedValue({ success: false }) };
      publisherRegistry.resolve.mockReturnValue(publisher);
      prisma.salesPostTarget.findMany.mockResolvedValue([{ status: 'FAILED' }]);

      await expect(service.dispatch('post-1', 'job-1')).rejects.toThrow(
        'Transição de status de post de venda não permitida',
      );
      expect(prisma.salesPost.update).not.toHaveBeenCalled();
    });

    it('não chama nenhum publisher quando o post já não existe mais (removido nesse meio-tempo)', async () => {
      prisma.salesPost.findUnique.mockResolvedValue(null);

      await service.dispatch('post-1', 'job-1');

      expect(publisherRegistry.resolve).not.toHaveBeenCalled();
      expect(prisma.salesPost.update).not.toHaveBeenCalled();
    });
  });
});
