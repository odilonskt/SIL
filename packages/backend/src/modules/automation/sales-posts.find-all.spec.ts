import { ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { CredentialCryptoService } from '../shared/crypto/credential-crypto.service';
import { PlanAccessService } from '../shared/plan-access/plan-access.service';
import { PrismaService } from '../shared/prisma/prisma.service';
import { PublicationMessageService } from '../content/publication-message.service';
import { ListSalesPostsQueryDto } from './dto/list-sales-posts-query.dto';
import { PublisherRegistryService } from './publishers/publisher-registry.service';
import { ProductCheckService } from './product-check.service';
import { PublishGuardService } from './publish-guard.service';
import { SalesPostDispatchQueueService } from './queue/sales-post-dispatch-queue.service';
import { SalesPostsService } from './sales-posts.service';

describe('SalesPostsService.findAll (limit)', () => {
  const build = async () => {
    const prisma = { salesPost: { findMany: jest.fn().mockResolvedValue([]) } };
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

  it('sem limit usa o teto padrao de 50, mais recentes primeiro, so do userId', async () => {
    const { service, prisma } = await build();
    await service.findAll('u1');
    expect(prisma.salesPost.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: 'u1' },
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
    );
  });

  it('respeita limit e status, sempre com where userId (usuario B nao vaza)', async () => {
    const { service, prisma } = await build();
    await service.findAll('A', 'DRAFT', 5);
    expect(prisma.salesPost.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { userId: 'A', status: 'DRAFT' }, take: 5 }),
    );
  });

  describe('DTO', () => {
    const pipe = new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
    });
    const validate = (q: object) =>
      pipe.transform(q, { type: 'query', metatype: ListSalesPostsQueryDto });

    const invalid = [
      { limit: 'abc' },
      { status: 'FOO' },
      { limit: '0' },
      { limit: '51' },
      { limit: '1.5' },
      { x: '1' },
    ];
    it.each(invalid)('400 para %j', async (q) => {
      await expect(validate(q)).rejects.toMatchObject({ status: 400 });
    });

    it('aceita limit valido, status e query vazia', async () => {
      await expect(validate({ limit: '5', status: 'DRAFT' })).resolves.toMatchObject({
        limit: 5,
        status: 'DRAFT',
      });
      await expect(validate({})).resolves.toBeDefined();
    });
  });
});
