import {
  ConflictException,
  ForbiddenException,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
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
  auditLog: { create: jest.Mock };
  $transaction: jest.Mock;
}

describe('SalesPostsService', () => {
  let service: SalesPostsService;
  let prisma: PrismaMock;
  let planAccess: {
    assertUserActive: jest.Mock;
    assertCanPublish: jest.Mock;
    assertPublishCadence: jest.Mock;
    withUserQuotaLock: jest.Mock;
    hasAutomationAccess: jest.Mock;
  };
  let dispatchQueue: { enqueue: jest.Mock };
  let publisherRegistry: { resolve: jest.Mock };
  let credentialCrypto: { decrypt: jest.Mock };
  let config: { get: jest.Mock };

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
      auditLog: { create: jest.fn().mockResolvedValue(undefined) },
      $transaction: jest.fn().mockResolvedValue([{ count: 1 }]),
    };
    planAccess = {
      assertUserActive: jest.fn().mockResolvedValue(undefined),
      assertCanPublish: jest.fn().mockResolvedValue(undefined),
      assertPublishCadence: jest.fn().mockResolvedValue(undefined),
      // #63: o lock real roda numa transação; aqui só repassa o prisma mock como tx.
      withUserQuotaLock: jest.fn((_userId: string, fn: (tx: unknown) => Promise<unknown>) =>
        fn(prisma),
      ),
      hasAutomationAccess: jest.fn().mockResolvedValue(true),
    };
    dispatchQueue = { enqueue: jest.fn().mockResolvedValue(undefined) };
    publisherRegistry = { resolve: jest.fn() };
    credentialCrypto = { decrypt: jest.fn().mockReturnValue('decrypted') };
    config = { get: jest.fn((_key: string, def?: number) => def) };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SalesPostsService,
        { provide: PrismaService, useValue: prisma },
        { provide: PlanAccessService, useValue: planAccess },
        { provide: PublisherRegistryService, useValue: publisherRegistry },
        { provide: CredentialCryptoService, useValue: credentialCrypto },
        { provide: SalesPostDispatchQueueService, useValue: dispatchQueue },
        { provide: ConfigService, useValue: config },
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

  describe('create (cadência por canal, #68)', () => {
    it('chama assertPublishCadence com os connectionIds do dto e o intervalo configurado, antes de criar o post', async () => {
      config.get.mockImplementation((key: string, def?: number) =>
        key === 'SALES_POST_MIN_CHANNEL_INTERVAL_SECONDS' ? 60 : def,
      );
      prisma.socialConnection.findMany.mockResolvedValue([{ id: 'conn-1' }]);
      prisma.salesPost.create.mockResolvedValue({ id: 'post-1' });
      prisma.salesPost.findFirst.mockResolvedValue({ id: 'post-1' });

      await service.create('user-1', { message: 'oferta', connectionIds: ['conn-1'] });

      expect(planAccess.assertPublishCadence).toHaveBeenCalledWith('user-1', ['conn-1'], 60);
    });

    it('propaga o erro de assertPublishCadence e não cria o post nem enfileira', async () => {
      planAccess.assertPublishCadence.mockRejectedValue(
        new ForbiddenException('Aguarde antes de publicar de novo neste canal'),
      );

      await expect(
        service.create('user-1', { message: 'oferta', connectionIds: ['conn-1'] }),
      ).rejects.toThrow(ForbiddenException);

      expect(prisma.salesPost.create).not.toHaveBeenCalled();
      expect(dispatchQueue.enqueue).not.toHaveBeenCalled();
    });
  });

  describe('create (quota atômica, #63)', () => {
    it('checa a quota e cria o post dentro do lock por usuário, e só enfileira depois', async () => {
      const order: string[] = [];
      planAccess.withUserQuotaLock.mockImplementationOnce(async (_userId, fn) => {
        order.push('lock:start');
        const result = await fn(prisma);
        order.push('lock:end');
        return result;
      });
      planAccess.assertCanPublish.mockImplementationOnce(async (_userId, tx) => {
        order.push(tx === prisma ? 'assertCanPublish(tx)' : 'assertCanPublish(sem tx)');
      });
      prisma.socialConnection.findMany.mockResolvedValue([{ id: 'conn-1' }]);
      prisma.salesPost.create.mockImplementation(async () => {
        order.push('create');
        return { id: 'post-1' };
      });
      dispatchQueue.enqueue.mockImplementation(async () => {
        order.push('enqueue');
      });
      prisma.salesPost.findFirst.mockResolvedValue({ id: 'post-1' });

      await service.create('user-1', { message: 'oferta', connectionIds: ['conn-1'] });

      expect(order).toEqual([
        'lock:start',
        'assertCanPublish(tx)',
        'create',
        'lock:end',
        'enqueue',
      ]);
    });
  });

  describe('falha de enqueue (#60)', () => {
    it('create: se o enqueue falhar, marca post e alvos FAILED e lança 503', async () => {
      prisma.socialConnection.findMany.mockResolvedValue([{ id: 'conn-1' }]);
      prisma.salesPost.create.mockResolvedValue({ id: 'post-1' });
      dispatchQueue.enqueue.mockRejectedValue(new Error('redis down'));

      await expect(
        service.create('user-1', { message: 'oferta', connectionIds: ['conn-1'] }),
      ).rejects.toThrow(ServiceUnavailableException);

      expect(prisma.salesPost.updateMany).toHaveBeenCalledWith({
        where: { id: 'post-1', userId: 'user-1', status: 'SCHEDULED' },
        data: { status: 'FAILED' },
      });
      expect(prisma.salesPostTarget.updateMany).toHaveBeenCalledWith({
        where: { salesPostId: 'post-1', status: 'SCHEDULED' },
        data: { status: 'FAILED', errorMessage: expect.any(String) },
      });
    });

    it('approve: se o enqueue falhar, marca post e alvos FAILED e lança 503', async () => {
      prisma.salesPost.findFirst.mockResolvedValueOnce({
        id: 'post-1',
        message: 'oferta',
        imageUrl: null,
        status: 'DRAFT',
        targets: [{ connectionId: 'conn-1' }],
      });
      prisma.socialConnection.findMany.mockResolvedValue([{ id: 'conn-1' }]);
      dispatchQueue.enqueue.mockRejectedValue(new Error('redis down'));

      await expect(service.approve('user-1', 'post-1')).rejects.toThrow(
        ServiceUnavailableException,
      );

      expect(prisma.salesPost.updateMany).toHaveBeenCalledWith({
        where: { id: 'post-1', userId: 'user-1', status: 'SCHEDULED' },
        data: { status: 'FAILED' },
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
        where: { id: 'post-1', userId: 'user-1', status: 'DRAFT' },
        data: { status: 'SCHEDULED' },
      });
      expect(dispatchQueue.enqueue).toHaveBeenCalledWith('post-1');
    });

    it('lança ConflictException (claim atômico, #67) se a escrita condicionada a status DRAFT não afetar nenhuma linha', async () => {
      prisma.salesPost.findFirst.mockResolvedValueOnce(draft);
      prisma.socialConnection.findMany.mockResolvedValue([{ id: 'conn-1' }, { id: 'conn-2' }]);
      prisma.$transaction.mockResolvedValueOnce([{ count: 0 }]);

      await expect(service.approve('user-1', 'post-1')).rejects.toThrow(ConflictException);
      expect(dispatchQueue.enqueue).not.toHaveBeenCalled();
    });

    it('o updateMany de approve inclui status: DRAFT no where (claim atômico, #67)', async () => {
      prisma.salesPost.findFirst
        .mockResolvedValueOnce(draft)
        .mockResolvedValueOnce({ id: 'post-1' });
      prisma.socialConnection.findMany.mockResolvedValue([{ id: 'conn-1' }, { id: 'conn-2' }]);

      await service.approve('user-1', 'post-1');

      expect(prisma.salesPost.updateMany).toHaveBeenCalledWith({
        where: { id: 'post-1', userId: 'user-1', status: 'DRAFT' },
        data: { status: 'SCHEDULED' },
      });
    });

    it('duas aprovações concorrentes do mesmo post: só uma grava e enfileira, a outra recebe conflito', async () => {
      // As duas chamadas leem DRAFT em getOwnedDraft antes de qualquer escrita
      // (corrida simulada: a leitura da 2ª "aconteceu" antes da escrita da 1ª).
      prisma.salesPost.findFirst
        .mockResolvedValueOnce(draft)
        .mockResolvedValueOnce({ id: 'post-1' })
        .mockResolvedValueOnce(draft);
      prisma.socialConnection.findMany.mockResolvedValue([{ id: 'conn-1' }, { id: 'conn-2' }]);
      prisma.$transaction
        .mockResolvedValueOnce([{ count: 1 }])
        .mockResolvedValueOnce([{ count: 0 }]);

      await service.approve('user-1', 'post-1');
      await expect(service.approve('user-1', 'post-1')).rejects.toThrow(ConflictException);

      expect(dispatchQueue.enqueue).toHaveBeenCalledTimes(1);
    });

    it('aprovação depois de rejeição concorrente: approve perde a corrida e recebe conflito', async () => {
      // reject já gravou CANCELED antes do updateMany de approve rodar: o
      // where com status: 'DRAFT' não bate em nenhuma linha.
      prisma.salesPost.findFirst.mockResolvedValueOnce(draft);
      prisma.socialConnection.findMany.mockResolvedValue([{ id: 'conn-1' }, { id: 'conn-2' }]);
      prisma.$transaction.mockResolvedValueOnce([{ count: 0 }]);

      await expect(service.approve('user-1', 'post-1')).rejects.toThrow(ConflictException);
      expect(dispatchQueue.enqueue).not.toHaveBeenCalled();
    });

    it('grava um AuditLog quando a aprovação é bem-sucedida (#74)', async () => {
      prisma.salesPost.findFirst
        .mockResolvedValueOnce(draft)
        .mockResolvedValueOnce({ id: 'post-1' });
      prisma.socialConnection.findMany.mockResolvedValue([{ id: 'conn-1' }, { id: 'conn-2' }]);

      await service.approve('user-1', 'post-1');

      expect(prisma.auditLog.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          entity: 'SalesPost',
          entityId: 'post-1',
          userId: 'user-1',
        }),
      });
    });

    it('não grava AuditLog quando a aprovação perde a corrida (conflito)', async () => {
      prisma.salesPost.findFirst.mockResolvedValueOnce(draft);
      prisma.socialConnection.findMany.mockResolvedValue([{ id: 'conn-1' }, { id: 'conn-2' }]);
      prisma.$transaction.mockResolvedValueOnce([{ count: 0 }]);

      await expect(service.approve('user-1', 'post-1')).rejects.toThrow(ConflictException);
      expect(prisma.auditLog.create).not.toHaveBeenCalled();
    });
  });

  describe('reject (claim atômico, #67)', () => {
    const draft = {
      id: 'post-1',
      message: 'oferta',
      imageUrl: null,
      status: 'DRAFT',
      targets: [{ connectionId: 'conn-1' }],
    };

    it('rejeita e enfileira nada quando o post pertence ao usuário e está em DRAFT', async () => {
      prisma.salesPost.findFirst
        .mockResolvedValueOnce(draft)
        .mockResolvedValueOnce({ id: 'post-1' });

      await service.reject('user-1', 'post-1');

      expect(prisma.salesPost.updateMany).toHaveBeenCalledWith({
        where: { id: 'post-1', userId: 'user-1', status: 'DRAFT' },
        data: { status: 'CANCELED' },
      });
      expect(dispatchQueue.enqueue).not.toHaveBeenCalled();
    });

    it('grava um AuditLog quando a rejeição é bem-sucedida (#74)', async () => {
      prisma.salesPost.findFirst
        .mockResolvedValueOnce(draft)
        .mockResolvedValueOnce({ id: 'post-1' });

      await service.reject('user-1', 'post-1');

      expect(prisma.auditLog.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          entity: 'SalesPost',
          entityId: 'post-1',
          userId: 'user-1',
        }),
      });
    });

    it('lança ConflictException se a escrita condicionada a status DRAFT não afetar nenhuma linha', async () => {
      prisma.salesPost.findFirst.mockResolvedValueOnce(draft);
      prisma.$transaction.mockResolvedValueOnce([{ count: 0 }]);

      await expect(service.reject('user-1', 'post-1')).rejects.toThrow(ConflictException);
      expect(prisma.auditLog.create).not.toHaveBeenCalled();
    });

    it('rejeição depois de aprovação concorrente: reject perde a corrida e recebe conflito (post segue SCHEDULED)', async () => {
      // approve já gravou SCHEDULED antes do updateMany de reject rodar: o
      // where com status: 'DRAFT' não bate em nenhuma linha. Não há nada que
      // "desfaça" o SCHEDULED gravado por approve — reject só falha.
      prisma.salesPost.findFirst.mockResolvedValueOnce(draft);
      prisma.$transaction.mockResolvedValueOnce([{ count: 0 }]);

      await expect(service.reject('user-1', 'post-1')).rejects.toThrow(ConflictException);
    });
  });

  describe('dispatch (retry seguro)', () => {
    const target = (connectionId: string, platform = 'TELEGRAM', isActive = true) => ({
      id: `target-${connectionId}`,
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
    const claimCallFor = (targetId: string) =>
      prisma.salesPostTarget.updateMany.mock.calls
        .map(([arg]) => arg)
        .find((arg) => arg.where.id === targetId);

    beforeEach(() => {
      // Claim atômico (#67): por padrão todo alvo consegue ser reivindicado
      // (count: 1) — os testes de corrida abaixo sobrescrevem isso por alvo.
      prisma.salesPostTarget.updateMany.mockResolvedValue({ count: 1 });
    });

    it('consulta só alvos SCHEDULED', async () => {
      prisma.salesPost.findUnique.mockResolvedValue(post([]));
      prisma.salesPostTarget.findMany.mockResolvedValue([{ status: 'SENT' }]);

      await service.dispatch('post-1', 'job-1');

      expect(prisma.salesPost.findUnique.mock.calls[0][0].select.targets.where).toEqual({
        status: 'SCHEDULED',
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

    it('post já num estado final (SENT): retorna sem publicar e sem gravar, em vez de tentar uma transição inválida (#67)', async () => {
      // Antes do retorno antecipado do #67, isso chegava a chamar publish() e
      // só então estourava InvalidSalesPostTransitionError ao tentar fechar o
      // post de novo. Com o guard de status, nem chega a tentar.
      prisma.salesPost.findUnique.mockResolvedValue(post([target('conn-2')], 'SENT'));
      publishers({ TELEGRAM: jest.fn().mockResolvedValue({ success: false }) });

      await expect(service.dispatch('post-1', 'job-1')).resolves.toBeUndefined();

      expect(publisherRegistry.resolve).not.toHaveBeenCalled();
      expect(prisma.salesPost.update).not.toHaveBeenCalled();
    });

    it('não chama nenhum publisher quando o post já não existe mais (removido nesse meio-tempo)', async () => {
      prisma.salesPost.findUnique.mockResolvedValue(null);

      await service.dispatch('post-1', 'job-1');

      expect(publisherRegistry.resolve).not.toHaveBeenCalled();
      expect(prisma.salesPost.update).not.toHaveBeenCalled();
    });

    describe('guarda de status e claim por alvo (#67)', () => {
      it('post CANCELED: nenhum publish é chamado, nenhum alvo é gravado, retorna sem lançar', async () => {
        prisma.salesPost.findUnique.mockResolvedValue(post([target('conn-a')], 'CANCELED'));

        await expect(service.dispatch('post-1', 'job-1')).resolves.toBeUndefined();

        expect(publisherRegistry.resolve).not.toHaveBeenCalled();
        expect(prisma.salesPostTarget.updateMany).not.toHaveBeenCalled();
        expect(prisma.salesPost.update).not.toHaveBeenCalled();
      });

      it('post DRAFT (nunca aprovado): nenhum publish é chamado e nada é gravado', async () => {
        prisma.salesPost.findUnique.mockResolvedValue(post([target('conn-a')], 'DRAFT'));

        await expect(service.dispatch('post-1', 'job-1')).resolves.toBeUndefined();

        expect(publisherRegistry.resolve).not.toHaveBeenCalled();
        expect(prisma.salesPostTarget.updateMany).not.toHaveBeenCalled();
        expect(prisma.salesPost.update).not.toHaveBeenCalled();
      });

      it('dois dispatch concorrentes do mesmo post: o alvo já reivindicado por outra execução não é processado de novo', async () => {
        prisma.salesPost.findUnique.mockResolvedValue(
          post([target('conn-a'), target('conn-b')]),
        );
        publishers({
          TELEGRAM: jest.fn().mockResolvedValue({ success: true }),
        });
        // conn-a ainda está livre (claim concede), conn-b já foi reivindicado
        // por outra execução concorrente (claim nega: count 0).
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
      });

      it('claim concedido inclui status SCHEDULED e claimedAt nulo/expirado no where, e grava claimedAt', async () => {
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

      it('claim expirado por worker morto (updateMany concede de novo): dispatch reivindica e publica', async () => {
        // Simula o Postgres concedendo o claim porque claimedAt está mais
        // velho que o TTL (a avaliação real do OR fica a cargo do banco; aqui
        // só provamos que, quando o updateMany concede (count: 1), o alvo é
        // processado normalmente).
        prisma.salesPost.findUnique.mockResolvedValue(post([target('conn-a')]));
        const publish = jest.fn().mockResolvedValue({ success: true });
        publishers({ TELEGRAM: publish });
        prisma.salesPostTarget.findMany.mockResolvedValue([{ status: 'SENT' }]);

        await service.dispatch('post-1', 'job-1');

        expect(publish).toHaveBeenCalledTimes(1);
        expect(writtenFor('conn-a').data).toMatchObject({ status: 'SENT', claimedAt: null });
      });

      it('ao gravar o resultado do alvo, limpa claimedAt de volta a nulo', async () => {
        prisma.salesPost.findUnique.mockResolvedValue(post([target('conn-a')]));
        publishers({
          TELEGRAM: jest.fn().mockResolvedValue({ success: false, errorMessage: 'X falhou' }),
        });
        prisma.salesPostTarget.findMany.mockResolvedValue([{ status: 'FAILED' }]);

        await service.dispatch('post-1', 'job-1');

        expect(writtenFor('conn-a').data).toMatchObject({ status: 'FAILED', claimedAt: null });
      });

      it('post com mais alvos que o tamanho do lote: publish roda em ondas sucessivas, nunca tudo de uma vez', async () => {
        const connectionIds = Array.from({ length: 7 }, (_, i) => `conn-${i}`);
        const targets = connectionIds.map((id) => target(id));
        prisma.salesPost.findUnique.mockResolvedValue(post(targets));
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

        // Espera toda a fila de microtasks pendente (claim por alvo + o
        // trecho síncrono de cada handler do lote) esvaziar, sem depender de
        // contar manualmente quantos "ticks" de Promise a implementação usa.
        const flushMicrotasks = () => new Promise<void>((resolve) => setImmediate(resolve));

        const dispatchPromise = service.dispatch('post-1', 'job-1');

        // Primeira onda: só os primeiros 5 alvos chamam publish de imediato.
        await flushMicrotasks();
        expect(publish).toHaveBeenCalledTimes(5);
        expect(maxInFlight).toBeLessThanOrEqual(5);

        // Libera a primeira onda — a segunda onda (2 alvos restantes) só
        // começa depois que a primeira termina.
        resolvers.splice(0).forEach((resolve) => resolve());
        await flushMicrotasks();
        expect(publish).toHaveBeenCalledTimes(7);

        resolvers.splice(0).forEach((resolve) => resolve());
        await dispatchPromise;

        expect(publish).toHaveBeenCalledTimes(7);
        for (const id of connectionIds) {
          expect(writtenFor(id).data).toMatchObject({ status: 'SENT' });
        }
      });
    });

    describe('log por alvo (#74)', () => {
      it('post com dois alvos, um de cada resultado: há uma linha de log por alvo com platform, connectionId, success e retryable', async () => {
        const logSpy = jest.spyOn(Logger.prototype, 'log').mockImplementation();
        prisma.salesPost.findUnique.mockResolvedValue(
          post([target('conn-a', 'TELEGRAM'), target('conn-b', 'DISCORD')]),
        );
        publishers({
          TELEGRAM: jest.fn().mockResolvedValue({ success: true }),
          DISCORD: jest
            .fn()
            .mockResolvedValue({ success: false, retryable: true, errorMessage: 'falhou' }),
        });
        prisma.salesPostTarget.findMany.mockResolvedValue([
          { status: 'SENT' },
          { status: 'SCHEDULED' },
        ]);

        // Um alvo retryable faz dispatch lançar RetryableDispatchError (depois
        // de gravar tudo) pro BullMQ retentar — comportamento existente,
        // ortogonal ao log por alvo que este teste verifica.
        await expect(service.dispatch('post-1', 'job-1', false)).rejects.toThrow(
          RetryableDispatchError,
        );

        const logged = logSpy.mock.calls.flat().map(String).join('\n');
        expect(logged).toContain('conn-a');
        expect(logged).toMatch(/TELEGRAM/);
        expect(logged).toMatch(/success.*true|true.*success/i);
        expect(logged).toContain('conn-b');
        expect(logged).toMatch(/DISCORD/);
        expect(logged).toMatch(/retryable.*true|true.*retryable/i);

        logSpy.mockRestore();
      });
    });
  });
});
