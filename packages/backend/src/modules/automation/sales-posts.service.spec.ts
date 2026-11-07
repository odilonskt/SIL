import {
  ForbiddenException,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { CredentialCryptoService } from '../shared/crypto/credential-crypto.service';
import { PlanAccessService } from '../shared/plan-access/plan-access.service';
import { PrismaService } from '../shared/prisma/prisma.service';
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
    hasAutomationAccess: jest.Mock;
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
      hasAutomationAccess: jest.fn().mockResolvedValue(true),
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
        prisma.$transaction.mockRejectedValue(new Error('banco fora'));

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

    it('cota estourada: aprovar rascunho devolve 403 e o post continua DRAFT (rascunho não consumiu cota)', async () => {
      prisma.salesPost.findFirst.mockResolvedValueOnce(draft);
      prisma.socialConnection.findMany.mockResolvedValue([{ id: 'conn-1' }, { id: 'conn-2' }]);
      planAccess.assertCanPublish.mockRejectedValueOnce(new ForbiddenException('limite'));

      await expect(service.approve('user-1', 'post-1')).rejects.toThrow(ForbiddenException);

      expect(planAccess.assertCanPublish).toHaveBeenCalledWith('user-1');
      expect(prisma.salesPost.updateMany).not.toHaveBeenCalled();
      expect(dispatchQueue.enqueue).not.toHaveBeenCalled();
    });

    it('lança NotFoundException se a escrita escopada não afetar nenhuma linha (dono mudou nesse meio-tempo)', async () => {
      prisma.salesPost.findFirst.mockResolvedValueOnce(draft);
      prisma.socialConnection.findMany.mockResolvedValue([{ id: 'conn-1' }, { id: 'conn-2' }]);
      prisma.$transaction.mockResolvedValueOnce([{ count: 0 }]);

      await expect(service.approve('user-1', 'post-1')).rejects.toThrow(NotFoundException);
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

  describe('dispatch (retry seguro)', () => {
    const target = (connectionId: string, platform = 'TELEGRAM', isActive = true) => ({
      connectionId,
      connection: { platform, credential: `enc-${connectionId}`, isActive },
    });
    const post = (targets: unknown[], status = 'SCHEDULED') => ({
      status,
      message: 'oferta',
      imageUrl: null,
      targets,
    });
    const publishers = (byPlatform: Record<string, jest.Mock>) =>
      publisherRegistry.resolve.mockImplementation((platform: string) => ({
        publish: byPlatform[platform],
      }));
    const writtenFor = (connectionId: string) =>
      prisma.salesPostTarget.updateMany.mock.calls
        .map(([arg]) => arg)
        .find((arg) => arg.where.connectionId === connectionId);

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
      );
      expect(publishB).toHaveBeenCalledWith(
        'decrypted',
        expect.objectContaining({ message: 'oferta' }),
      );
      expect(prisma.salesPost.findUnique.mock.calls[0][0].select.targets.select.message).toBe(true);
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

    it('rejeita e não grava quando o post já está num estado final e o cálculo resultaria numa transição inválida', async () => {
      prisma.salesPost.findUnique.mockResolvedValue(post([target('conn-2')], 'SENT'));
      publishers({ TELEGRAM: jest.fn().mockResolvedValue({ success: false }) });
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
