import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { MAX_SUGGESTIONS_PER_DAY, ProductsService } from './products.service';
import { NotificationsService } from '../notifications/notifications.service';
import { Prisma } from '../../../generated/prisma/client';
import { PrismaService } from '../shared/prisma/prisma.service';
import { RedisService } from '../shared/redis/redis.service';

interface PrismaMock {
  product: {
    create: jest.Mock;
    findMany: jest.Mock;
    findUnique: jest.Mock;
    findFirst: jest.Mock;
    update: jest.Mock;
    delete: jest.Mock;
    count: jest.Mock;
  };
  productViewLog: { create: jest.Mock; count: jest.Mock; deleteMany: jest.Mock };
  feedback: { count: jest.Mock };
  campaignProduct: { count: jest.Mock };
  $transaction: jest.Mock;
  user: { findUnique: jest.Mock };
  auditLog: { create: jest.Mock };
}

describe('ProductsService', () => {
  let service: ProductsService;
  let prisma: PrismaMock;
  let notifications: { create: jest.Mock };
  let redis: { claimOnce: jest.Mock };

  beforeEach(async () => {
    prisma = {
      product: {
        create: jest.fn(),
        findMany: jest.fn(),
        findUnique: jest.fn(),
        findFirst: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
        count: jest.fn(),
      },
      productViewLog: { create: jest.fn(), count: jest.fn(), deleteMany: jest.fn() },
      feedback: { count: jest.fn() },
      campaignProduct: { count: jest.fn() },
      $transaction: jest.fn(),
      user: { findUnique: jest.fn() },
      auditLog: { create: jest.fn() },
    };
    notifications = { create: jest.fn() };
    const seen = new Set<string>();
    redis = { claimOnce: jest.fn(async (k: string) => !seen.has(k) && !!seen.add(k)) };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ProductsService,
        { provide: PrismaService, useValue: prisma },
        { provide: NotificationsService, useValue: notifications },
        { provide: RedisService, useValue: redis },
      ],
    }).compile();

    prisma.$transaction.mockImplementation((fn: (tx: PrismaMock) => unknown) => fn(prisma));

    service = module.get<ProductsService>(ProductsService);
  });

  describe('preço original (BR-MKT-012)', () => {
    const base = {
      name: 'x',
      description: 'd',
      categoryId: 'c',
      marketplace: 'AMAZON',
      affiliateUrl: 'https://a.co/x',
    };

    beforeEach(() => prisma.user.findUnique.mockResolvedValue({ role: 'ADMIN' }));

    it('create recusa originalPrice menor que price e não grava', async () => {
      await expect(
        service.create('admin-1', { ...base, price: 80, originalPrice: 50 } as never),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.product.create).not.toHaveBeenCalled();
    });

    it('update recusa o mesmo caso e aceita igual ou maior', async () => {
      await expect(
        service.update('p1', 'admin-1', { price: 80, originalPrice: 79.99 }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.product.update).not.toHaveBeenCalled();
      await service.update('p1', 'admin-1', { price: 80, originalPrice: 80 });
      expect(prisma.product.update).toHaveBeenCalledTimes(1);
    });

    it('suggest (usuário comum e bot) recusa o mesmo caso sem gastar a cota', async () => {
      await expect(
        service.suggest('user-1', { ...base, price: 80, originalPrice: 50 } as never),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.product.count).not.toHaveBeenCalled();
      expect(prisma.product.create).not.toHaveBeenCalled();
    });

    it('com um só dos campos não bloqueia', async () => {
      await service.update('p1', 'admin-1', { originalPrice: 10 });
      expect(prisma.product.update).toHaveBeenCalledTimes(1);
    });
  });

  describe('create/update/remove (admin-only)', () => {
    describe('priceCheckedAt (#479)', () => {
      beforeEach(() => {
        prisma.user.findUnique.mockResolvedValue({ role: 'ADMIN' });
        prisma.product.create.mockResolvedValue({ id: 'prod-1' });
        prisma.product.update.mockResolvedValue({ id: 'prod-1' });
      });

      it('create com preço grava priceCheckedAt; sem preço não', async () => {
        const base = { name: 'x', description: 'x', categoryId: 'cat-1' };

        await service.create('admin-1', { ...base, price: 10 });
        expect(prisma.product.create.mock.calls[0][0].data.priceCheckedAt).toBeInstanceOf(Date);

        await service.create('admin-1', base);
        expect(prisma.product.create.mock.calls[1][0].data).not.toHaveProperty('priceCheckedAt');
      });

      it('update que muda o preço regrava priceCheckedAt; outro campo não', async () => {
        await service.update('p1', 'admin-1', { price: 12 });
        expect(prisma.product.update.mock.calls[0][0].data.priceCheckedAt).toBeInstanceOf(Date);

        await service.update('p1', 'admin-1', { name: 'novo' });
        expect(prisma.product.update.mock.calls[1][0].data).not.toHaveProperty('priceCheckedAt');
      });
    });

    it('rejeita create quando o usuário não é admin', async () => {
      prisma.user.findUnique.mockResolvedValue({ role: 'USER' });

      await expect(
        service.create('user-1', {
          name: 'x',
          description: 'x',
          categoryId: 'cat-1',
        }),
      ).rejects.toThrow(ForbiddenException);
      expect(prisma.product.create).not.toHaveBeenCalled();
    });

    it('permite create quando o usuário é admin', async () => {
      prisma.user.findUnique.mockResolvedValue({ role: 'ADMIN' });
      prisma.product.create.mockResolvedValue({ id: 'prod-1' });

      await service.create('admin-1', {
        name: 'x',
        description: 'x',
        categoryId: 'cat-1',
      });

      expect(prisma.product.create).toHaveBeenCalled();
    });

    it('rejeita remove quando o usuário não é admin', async () => {
      prisma.user.findUnique.mockResolvedValue({ role: 'USER' });

      await expect(service.remove('prod-1', 'user-1')).rejects.toThrow(ForbiddenException);
      expect(prisma.product.delete).not.toHaveBeenCalled();
    });

    describe('remove (dependências)', () => {
      beforeEach(() => {
        prisma.user.findUnique.mockResolvedValue({ role: 'ADMIN' });
        prisma.product.findUnique.mockResolvedValue({ id: 'prod-1', name: 'x' });
        prisma.feedback.count.mockResolvedValue(0);
        prisma.campaignProduct.count.mockResolvedValue(0);
        prisma.product.delete.mockResolvedValue({ id: 'prod-1' });
      });

      it('sem feedback nem campanha: apaga os logs de visualização e o produto', async () => {
        await service.remove('prod-1', 'admin-1');
        expect(prisma.productViewLog.deleteMany).toHaveBeenCalledWith({
          where: { productId: 'prod-1' },
        });
        expect(prisma.product.delete).toHaveBeenCalledWith({ where: { id: 'prod-1' } });
      });

      it.each([
        ['feedback', () => prisma.feedback.count.mockResolvedValue(2)],
        ['campanha', () => prisma.campaignProduct.count.mockResolvedValue(1)],
      ])('com %s: 409 e nada é apagado', async (_n, arrange) => {
        arrange();
        await expect(service.remove('prod-1', 'admin-1')).rejects.toThrow(ConflictException);
        expect(prisma.productViewLog.deleteMany).not.toHaveBeenCalled();
        expect(prisma.product.delete).not.toHaveBeenCalled();
      });

      it('inexistente: 404', async () => {
        prisma.product.findUnique.mockResolvedValue(null);
        await expect(service.remove('nope', 'admin-1')).rejects.toThrow(NotFoundException);
        expect(prisma.$transaction).not.toHaveBeenCalled();
      });

      it('corrida: P2003 na exclusão passa intacto (o filtro global converte em 409)', async () => {
        const fkError = new Prisma.PrismaClientKnownRequestError('fk', {
          code: 'P2003',
          clientVersion: 'x',
        });
        prisma.product.delete.mockRejectedValue(fkError);
        await expect(service.remove('prod-1', 'admin-1')).rejects.toBe(fkError);
      });
    });
  });

  describe('findOne', () => {
    it('lança NotFoundException quando o produto não existe', async () => {
      prisma.product.findUnique.mockResolvedValue(null);

      await expect(service.findOne('missing-id')).rejects.toThrow(NotFoundException);
    });

    it('lança NotFoundException pra um produto que existe mas não está aprovado (evita enumerar PENDING/REJECTED)', async () => {
      prisma.product.findUnique.mockResolvedValue({ id: 'prod-1', status: 'PENDING' });

      await expect(service.findOne('prod-1')).rejects.toThrow(NotFoundException);
    });

    it('retorna o produto quando está aprovado', async () => {
      prisma.product.findUnique.mockResolvedValue({ id: 'prod-1', status: 'APPROVED' });

      await expect(service.findOne('prod-1')).resolves.toEqual({
        id: 'prod-1',
        status: 'APPROVED',
      });
    });

    it('só registra um ProductViewLog quando ip ou userAgent são informados', async () => {
      prisma.product.findUnique.mockResolvedValue({ id: 'prod-1', status: 'APPROVED' });

      await service.findOne('prod-1');
      expect(prisma.productViewLog.create).not.toHaveBeenCalled();

      await service.findOne('prod-1', '127.0.0.1');
      expect(prisma.productViewLog.create).toHaveBeenCalledTimes(1);
    });
  });

  describe('findOne: dedupe da view', () => {
    const approved = { id: 'prod-1', status: 'APPROVED' };

    it('id inexistente dá 404 sem gravar log nem reservar chave', async () => {
      prisma.product.findUnique.mockResolvedValue(null);
      await expect(service.findOne('x', '1.1.1.1', 'ua')).rejects.toThrow(NotFoundException);
      expect(prisma.productViewLog.create).not.toHaveBeenCalled();
    });

    it.each(['PENDING', 'REJECTED'])('produto %s dá 404 sem gravar log', async (status) => {
      prisma.product.findUnique.mockResolvedValue({ id: 'prod-1', status });
      await expect(service.findOne('prod-1', '1.1.1.1', 'ua')).rejects.toThrow(NotFoundException);
      expect(prisma.productViewLog.create).not.toHaveBeenCalled();
    });

    it('três chamadas do mesmo IP gravam uma vez; IP diferente grava de novo', async () => {
      prisma.product.findUnique.mockResolvedValue(approved);
      for (let i = 0; i < 3; i++) await service.findOne('prod-1', '1.1.1.1', 'ua');
      expect(prisma.productViewLog.create).toHaveBeenCalledTimes(1);
      await service.findOne('prod-1', '2.2.2.2', 'ua');
      expect(prisma.productViewLog.create).toHaveBeenCalledTimes(2);
    });

    it('chave usa sha256 do IP, nunca o IP em claro, com janela de 1800 s', async () => {
      prisma.product.findUnique.mockResolvedValue(approved);
      await service.findOne('prod-1', '1.1.1.1', 'ua');
      const [key, ttl] = redis.claimOnce.mock.calls[0];
      expect(key).toMatch(/^dedupe:product-view:prod-1:[0-9a-f]{64}$/);
      expect(key).not.toContain('1.1.1.1');
      expect(ttl).toBe(1800);
    });

    it('ip ausente (só userAgent) pula o dedupe e grava a cada visualização', async () => {
      prisma.product.findUnique.mockResolvedValue(approved);
      await service.findOne('prod-1', undefined, 'ua');
      await service.findOne('prod-1', undefined, 'ua');
      expect(redis.claimOnce).not.toHaveBeenCalled();
      expect(prisma.productViewLog.create).toHaveBeenCalledTimes(2);
    });

    it('Redis falhando (claimOnce true) grava e responde', async () => {
      prisma.product.findUnique.mockResolvedValue(approved);
      redis.claimOnce.mockResolvedValue(true);
      await expect(service.findOne('prod-1', '1.1.1.1', 'ua')).resolves.toBeDefined();
      expect(prisma.productViewLog.create).toHaveBeenCalledTimes(1);
    });
  });

  describe('findApprovedSummary (detalhe da API pública)', () => {
    // Emula o filtro do where sobre uma "tabela" em memória: o mock só
    // devolve a linha se id E status baterem com o que o service pediu.
    const rows = [
      { id: 'approved', status: 'APPROVED', name: 'A' },
      { id: 'pending', status: 'PENDING', name: 'P' },
      { id: 'rejected', status: 'REJECTED', name: 'R' },
      { id: 'archived', status: 'ARCHIVED', name: 'X' },
    ];

    beforeEach(() => {
      prisma.product.findFirst.mockImplementation(
        ({ where }: { where: { id: string; status?: string } }) =>
          Promise.resolve(
            rows.find(
              (row) =>
                row.id === where.id && (where.status === undefined || row.status === where.status),
            ) ?? null,
          ),
      );
    });

    it('retorna o produto aprovado', async () => {
      await expect(service.findApprovedSummary('approved')).resolves.toMatchObject({
        id: 'approved',
      });
    });

    it.each(['pending', 'rejected', 'archived'])(
      'lança NotFoundException para produto %s (tratado como inexistente)',
      async (id) => {
        await expect(service.findApprovedSummary(id)).rejects.toThrow(NotFoundException);
      },
    );

    it('lança NotFoundException para id inexistente', async () => {
      await expect(service.findApprovedSummary('missing')).rejects.toThrow(NotFoundException);
    });

    it('filtra por status APPROVED no where e usa select explícito sem feedbacks', async () => {
      await service.findApprovedSummary('approved');

      const args = prisma.product.findFirst.mock.calls[0][0] as {
        where: unknown;
        select: Record<string, unknown>;
        include?: unknown;
      };
      expect(args.where).toEqual({ id: 'approved', status: 'APPROVED' });
      expect(args.include).toBeUndefined();
      expect(Object.keys(args.select).sort()).toEqual(
        [
          '_count',
          'category',
          'createdAt',
          'description',
          'id',
          'imageUrl',
          'name',
          'originalPrice',
          'price',
        ].sort(),
      );
      expect(args.select).not.toHaveProperty('feedbacks');
      expect(args.select).not.toHaveProperty('suggestedByUserId');
    });

    it('nunca grava ProductViewLog (nem no sucesso, nem no 404)', async () => {
      await service.findApprovedSummary('approved');
      await expect(service.findApprovedSummary('pending')).rejects.toThrow(NotFoundException);

      expect(prisma.productViewLog.create).not.toHaveBeenCalled();
    });
  });

  describe('findRandomApproved', () => {
    it('lança NotFoundException quando não há produtos aprovados pro filtro', async () => {
      prisma.product.count.mockResolvedValue(0);

      await expect(service.findRandomApproved(undefined, 'owner-1')).rejects.toThrow(
        NotFoundException,
      );
      expect(prisma.product.findMany).not.toHaveBeenCalled();
    });

    it('sempre filtra por status APPROVED', async () => {
      prisma.product.count.mockResolvedValue(1);
      prisma.product.findMany.mockResolvedValue([{ id: 'prod-1' }]);

      await service.findRandomApproved('cat-1', 'owner-1');

      expect(prisma.product.count).toHaveBeenCalledWith({
        where: { status: 'APPROVED', categoryId: 'cat-1' },
      });
    });

    it('pede só o link do dono da chave (where { userId }), nunca o do primeiro usuário que calhar', async () => {
      prisma.product.count.mockResolvedValue(1);
      prisma.product.findMany.mockResolvedValue([{ id: 'prod-1', affiliateLinks: [] }]);

      await service.findRandomApproved('cat-1', 'owner-1');

      const { select } = prisma.product.findMany.mock.calls[0][0] as {
        select: Record<string, unknown>;
      };
      expect(select.affiliateLinks).toEqual({
        where: { userId: 'owner-1' },
        select: { generatedUrl: true, marketplace: true },
        take: 1,
      });
    });

    it('dono sem link para o produto sorteado: devolve o produto com affiliateLinks vazio', async () => {
      prisma.product.count.mockResolvedValue(1);
      prisma.product.findMany.mockResolvedValue([{ id: 'prod-1', affiliateLinks: [] }]);

      await expect(service.findRandomApproved(undefined, 'owner-1')).resolves.toEqual({
        id: 'prod-1',
        affiliateLinks: [],
      });
    });
  });

  // Rotas públicas (sem login ou com chave): lista explícita de campos, nunca o produto inteiro, que traria
  // suggestedByUserId (id interno de quem sugeriu).
  describe('rotas públicas: lista explícita de campos (sem suggestedByUserId nem curtidas por pessoa)', () => {
    // Campos que o frontend consome (components/products/types.ts, Product).
    const FRONTEND_FIELDS = [
      '_count',
      'category',
      'categoryId',
      'createdAt',
      'description',
      'id',
      'imageUrl',
      'name',
      'originalPrice',
      'price',
      'status',
      'updatedAt',
    ];

    interface ProductQuery {
      where?: unknown;
      include?: unknown;
      select?: Record<string, unknown>;
    }

    it('findAll: select explícito (sem include), só aprovados, com os campos do frontend', async () => {
      prisma.product.findMany.mockResolvedValue([]);
      prisma.product.count.mockResolvedValue(0);

      await service.findAll();

      const args = prisma.product.findMany.mock.calls[0][0] as ProductQuery;
      expect(args.include).toBeUndefined();
      expect(args.where).toEqual({ status: 'APPROVED' });
      expect(Object.keys(args.select).sort()).toEqual(FRONTEND_FIELDS);
    });

    it('findOne: sem suggestedByUserId e sem a lista de curtidas, só _count.likes em cada feedback', async () => {
      prisma.product.findUnique.mockResolvedValue({ id: 'prod-1', status: 'APPROVED' });

      await service.findOne('prod-1');

      const args = prisma.product.findUnique.mock.calls[0][0] as ProductQuery;
      expect(args.include).toBeUndefined();
      expect(Object.keys(args.select).sort()).toEqual([...FRONTEND_FIELDS, 'feedbacks'].sort());
      const feedbacks = args.select.feedbacks as {
        include?: Record<string, unknown>;
        select?: Record<string, unknown>;
      };
      const requested = feedbacks.include ?? feedbacks.select;
      expect(requested).not.toHaveProperty('likes');
      expect(requested._count).toEqual({ select: { likes: true } });
      expect(requested.user).toBeDefined();
    });

    it('getStats: os produtos mais avaliados também saem com select explícito', async () => {
      prisma.product.count.mockResolvedValue(0);
      prisma.productViewLog.count.mockResolvedValue(0);
      prisma.feedback.count.mockResolvedValue(0);
      prisma.product.findMany.mockResolvedValue([]);

      await service.getStats();

      const args = prisma.product.findMany.mock.calls[0][0] as ProductQuery;
      expect(args.include).toBeUndefined();
      expect(args.where).toEqual({ status: 'APPROVED' });
      expect(Object.keys(args.select).sort()).toEqual(FRONTEND_FIELDS);
    });
  });

  describe('approve/reject/archive', () => {
    it('lança NotFoundException quando o produto não existe', async () => {
      prisma.product.findUnique.mockResolvedValue(null);

      await expect(service.approve('missing-id')).rejects.toThrow(NotFoundException);
      expect(prisma.product.update).not.toHaveBeenCalled();
    });

    it('atualiza o status pra APPROVED', async () => {
      prisma.product.findUnique.mockResolvedValue({ id: 'prod-1' });
      prisma.product.update.mockResolvedValue({ id: 'prod-1', status: 'APPROVED' });

      await service.approve('prod-1');

      expect(prisma.product.update).toHaveBeenCalledWith({
        where: { id: 'prod-1' },
        data: { status: 'APPROVED' },
      });
    });

    it('não notifica ninguém quando o produto não veio de uma sugestão (suggestedByUserId nulo)', async () => {
      prisma.product.findUnique.mockResolvedValue({ id: 'prod-1', suggestedByUserId: null });
      prisma.product.update.mockResolvedValue({ id: 'prod-1', status: 'APPROVED' });

      await service.approve('prod-1');

      expect(notifications.create).not.toHaveBeenCalled();
    });

    it('notifica quem sugeriu o produto ao aprovar', async () => {
      prisma.product.findUnique.mockResolvedValue({
        id: 'prod-1',
        name: 'Fone X',
        suggestedByUserId: 'user-1',
      });
      prisma.product.update.mockResolvedValue({ id: 'prod-1', status: 'APPROVED' });

      await service.approve('prod-1');

      expect(notifications.create).toHaveBeenCalledWith(
        'user-1',
        expect.objectContaining({ type: 'PRODUCT_APPROVED' }),
      );
    });

    it('notifica quem sugeriu o produto ao rejeitar', async () => {
      prisma.product.findUnique.mockResolvedValue({
        id: 'prod-1',
        name: 'Fone X',
        suggestedByUserId: 'user-1',
      });
      prisma.product.update.mockResolvedValue({ id: 'prod-1', status: 'REJECTED' });

      await service.reject('prod-1');

      expect(notifications.create).toHaveBeenCalledWith(
        'user-1',
        expect.objectContaining({ type: 'PRODUCT_REJECTED' }),
      );
    });
  });

  describe('suggest (sugestão de produto por usuário comum)', () => {
    it('cria o produto como PENDING com suggestedByUserId, sem checar papel de admin', async () => {
      prisma.product.create.mockResolvedValue({ id: 'prod-1', status: 'PENDING' });

      await service.suggest('user-1', {
        name: 'Fone X',
        description: 'desc',
        categoryId: 'cat-1',
      });

      expect(prisma.user.findUnique).not.toHaveBeenCalled();
      expect(prisma.product.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            name: 'Fone X',
            status: 'PENDING',
            suggestedByUserId: 'user-1',
          }),
        }),
      );
      expect(prisma.auditLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ action: 'PRODUCT_SUGGESTED', userId: 'user-1' }),
        }),
      );
    });

    describe('teto de sugestões por usuário em 24 h (#81)', () => {
      const dto = { name: 'Fone X', description: 'desc', categoryId: 'cat-1' };

      afterEach(() => {
        jest.useRealTimers();
      });

      it('recusa com 429 quando o usuário já sugeriu o teto, sem criar nem auditar nada', async () => {
        prisma.product.count.mockResolvedValue(MAX_SUGGESTIONS_PER_DAY);

        await expect(service.suggest('user-1', dto)).rejects.toMatchObject({ status: 429 });

        expect(prisma.product.create).not.toHaveBeenCalled();
        expect(prisma.auditLog.create).not.toHaveBeenCalled();
      });

      it('ainda aceita a última sugestão dentro do teto', async () => {
        prisma.product.count.mockResolvedValue(MAX_SUGGESTIONS_PER_DAY - 1);
        prisma.product.create.mockResolvedValue({ id: 'prod-1', status: 'PENDING' });

        await service.suggest('user-1', dto);

        expect(prisma.product.create).toHaveBeenCalledTimes(1);
      });

      it('conta só as sugestões do próprio usuário na janela móvel de 24 h', async () => {
        jest.useFakeTimers().setSystemTime(new Date('2026-11-07T12:00:00.000Z'));
        prisma.product.count.mockResolvedValue(0);
        prisma.product.create.mockResolvedValue({ id: 'prod-1', status: 'PENDING' });

        await service.suggest('user-1', dto);

        expect(prisma.product.count).toHaveBeenCalledWith({
          where: {
            suggestedByUserId: 'user-1',
            createdAt: { gte: new Date('2026-11-06T12:00:00.000Z') },
          },
        });
      });
    });
  });
});
