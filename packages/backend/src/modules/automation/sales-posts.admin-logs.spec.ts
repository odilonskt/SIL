import { Test } from '@nestjs/testing';
import { CredentialCryptoService } from '../shared/crypto/credential-crypto.service';
import { PlanAccessService } from '../shared/plan-access/plan-access.service';
import { PrismaService } from '../shared/prisma/prisma.service';
import { PublicationMessageService } from '../content/publication-message.service';
import { PublisherRegistryService } from './publishers/publisher-registry.service';
import { ProductCheckService } from './product-check.service';
import { PublishGuardService } from './publish-guard.service';
import { SalesPostDispatchQueueService } from './queue/sales-post-dispatch-queue.service';
import { SalesPostsService } from './sales-posts.service';

// Dado pessoal em respostas de vendas: o e-mail do dono da conexão só para ADMIN (log de admin) e nenhuma
// identificação do autor no feed público. O que se prova aqui é o que o serviço PEDE ao banco; o efeito na
// resposta, com um banco que respeita `select`, está em modules/response-leaks.spec.ts.
describe('SalesPostsService: dado pessoal em logs de admin e no feed público', () => {
  interface LogQuery {
    where: Record<string, unknown>;
    select: {
      connection: {
        select: Record<string, unknown> & { user: { select: Record<string, boolean> } };
      };
    };
    take: number;
  }

  const build = async () => {
    const prisma = {
      user: { findUnique: jest.fn() },
      salesPostTarget: { findMany: jest.fn().mockResolvedValue([]) },
      salesPost: { findMany: jest.fn().mockResolvedValue([]) },
    };
    const mod = await Test.createTestingModule({
      providers: [
        SalesPostsService,
        { provide: PrismaService, useValue: prisma },
        { provide: PlanAccessService, useValue: {} },
        { provide: PublisherRegistryService, useValue: {} },
        { provide: CredentialCryptoService, useValue: {} },
        { provide: SalesPostDispatchQueueService, useValue: {} },
        { provide: PublishGuardService, useValue: {} },
        { provide: PublicationMessageService, useValue: {} },
        { provide: ProductCheckService, useValue: {} },
      ],
    }).compile();
    return { service: mod.get(SalesPostsService), prisma };
  };

  const logQuery = (prisma: { salesPostTarget: { findMany: jest.Mock } }) =>
    prisma.salesPostTarget.findMany.mock.calls[0][0] as LogQuery;

  describe('findAllLogsForAdmin', () => {
    it('ADMIN: connection.user traz id, name e email', async () => {
      const { service, prisma } = await build();
      prisma.user.findUnique.mockResolvedValue({ role: 'ADMIN' });

      await service.findAllLogsForAdmin(undefined, undefined, 'admin-1');

      expect(logQuery(prisma).select.connection.select.user).toEqual({
        select: { id: true, name: true, email: true },
      });
    });

    it('ANALYST: connection.user traz só id e name; a chave email nem é pedida', async () => {
      const { service, prisma } = await build();
      prisma.user.findUnique.mockResolvedValue({ role: 'ANALYST' });

      await service.findAllLogsForAdmin(undefined, undefined, 'analyst-1');

      const { user } = logQuery(prisma).select.connection.select;
      expect(user).toEqual({ select: { id: true, name: true } });
      expect(user.select).not.toHaveProperty('email');
    });

    it('o papel vem do banco (não da claim do JWT, que vale 7 dias): quem foi rebaixado não recebe e-mail', async () => {
      const { service, prisma } = await build();
      prisma.user.findUnique.mockResolvedValue({ role: 'ANALYST' });

      await service.findAllLogsForAdmin(undefined, undefined, 'ex-admin-1');

      expect(prisma.user.findUnique).toHaveBeenCalledWith({
        where: { id: 'ex-admin-1' },
        select: { role: true },
      });
      expect(logQuery(prisma).select.connection.select.user.select).not.toHaveProperty('email');
    });

    it.each([
      ['sem solicitante identificado (ex.: bot do Discord)', undefined, undefined],
      ['usuário que não existe mais', 'ghost-1', null],
      ['papel USER', 'user-1', { role: 'USER' }],
      ['papel SUPPORT', 'support-1', { role: 'SUPPORT' }],
    ])('%s: mínimo, sem e-mail', async (_caso, viewerId, userRow) => {
      const { service, prisma } = await build();
      prisma.user.findUnique.mockResolvedValue(userRow);

      await service.findAllLogsForAdmin(undefined, undefined, viewerId);

      expect(logQuery(prisma).select.connection.select.user.select).not.toHaveProperty('email');
    });

    it('sem solicitante nem consulta o papel (nada a decidir)', async () => {
      const { service, prisma } = await build();

      await service.findAllLogsForAdmin();

      expect(prisma.user.findUnique).not.toHaveBeenCalled();
    });

    it('nunca pede a credencial da conexão e mantém filtros e teto de 200', async () => {
      const { service, prisma } = await build();
      prisma.user.findUnique.mockResolvedValue({ role: 'ADMIN' });

      await service.findAllLogsForAdmin('TELEGRAM', 'FAILED', 'admin-1');

      const query = logQuery(prisma);
      expect(JSON.stringify(query.select)).not.toContain('credential');
      // Alvo de conexão removida (#70) guarda a plataforma no próprio alvo: o filtro cobre os dois.
      expect(query.where).toEqual({
        OR: [{ connection: { platform: 'TELEGRAM' } }, { platform: 'TELEGRAM' }],
        status: 'FAILED',
      });
      expect(query.take).toBe(200);
    });
  });

  describe('getPublicFeed', () => {
    it('não pede user (nem nome nem id do autor): só id, message, imageUrl, createdAt e affiliateLink', async () => {
      const { service, prisma } = await build();

      await service.getPublicFeed();

      const { select } = prisma.salesPost.findMany.mock.calls[0][0] as {
        select: Record<string, unknown>;
      };
      expect(select).not.toHaveProperty('user');
      expect(Object.keys(select).sort()).toEqual([
        'affiliateLink',
        'createdAt',
        'id',
        'imageUrl',
        'message',
      ]);
      expect(select.affiliateLink).toEqual({ select: { generatedUrl: true, marketplace: true } });
    });
  });
});
