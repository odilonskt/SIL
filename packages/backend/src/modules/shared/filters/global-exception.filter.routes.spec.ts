import { INestApplication, Provider, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { Prisma } from '../../../../generated/prisma/client';
import { AffiliateLinksController } from '../../affiliate-links/affiliate-links.controller';
import { AffiliateLinksService } from '../../affiliate-links/affiliate-links.service';
import { MarketplaceProviderRegistry } from '../../marketplace/marketplace-provider.registry';
import { MarketplaceTagsService } from '../../marketplace/marketplace-tags.service';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../../auth/guards/roles.guard';
import { CategoriesController } from '../../categories/categories.controller';
import { CategoriesService } from '../../categories/categories.service';
import { FeedbackController } from '../../feedback/feedback.controller';
import { FeedbackService } from '../../feedback/feedback.service';
import { HealthController } from '../../health/health.controller';
import { HealthService } from '../../health/health.service';
import { StatusSubscriptionService } from '../../health/status-subscription.service';
import { MailService } from '../mail/mail.service';
import { NotificationsService } from '../../notifications/notifications.service';
import { ProductsController } from '../../products/products.controller';
import { ProductsService } from '../../products/products.service';
import { PlanAccessService } from '../plan-access/plan-access.service';
import { PrismaService } from '../prisma/prisma.service';
import { RedisService } from '../redis/redis.service';
import {
  globalExceptionFilterProviders,
  PRISMA_FOREIGN_KEY_DELETE_MESSAGE,
  PRISMA_FOREIGN_KEY_MESSAGE,
} from './global-exception.filter';

/**
 * As 6 rotas de #86 que hoje respondem 500 por um erro previsível do Prisma.
 *
 * Usa os controllers e services REAIS; só o `PrismaService` (e as dependências
 * externas dos services) são dobles, e o doble lança o mesmo
 * `PrismaClientKnownRequestError` que o Prisma lança de verdade (código, meta
 * e mensagem com nome de tabela/constraint). Não há Postgres neste ambiente de
 * teste unitário; o contrato testado aqui é "erro previsível -> status certo".
 */

const ADMIN = { userId: 'admin-1', email: 'admin@example.com', role: 'ADMIN', name: 'Admin' };
const MISSING_ID = '00000000-0000-4000-8000-000000000000';
const OTHER_ID = '11111111-1111-4111-8111-111111111111';

// Texto que o Prisma realmente produz e que NUNCA pode chegar ao cliente.
const PRISMA_LEAK =
  /Product|Category|AffiliateLink|FeedbackLike|StatusIncident|fkey|_key|constraint|prisma|invocation/i;

function prismaError(code: string, meta: Record<string, unknown>, invocation = 'model.op') {
  return new Prisma.PrismaClientKnownRequestError(
    `Invalid \`prisma.${invocation}()\` invocation: constraint \`Model_field_key\` failed (${code})`,
    { code, clientVersion: 'test', meta },
  );
}

function buildPrismaMock() {
  const mock = {
    user: { findUnique: jest.fn().mockResolvedValue({ role: 'ADMIN' }) },
    product: {
      update: jest.fn(),
      create: jest.fn(),
      delete: jest.fn(),
      findUnique: jest.fn(),
    },
    category: { findUnique: jest.fn(), update: jest.fn(), create: jest.fn() },
    affiliateLink: { create: jest.fn() },
    auditLog: { create: jest.fn().mockResolvedValue({}) },
    statusIncident: { update: jest.fn() },
    feedback: {
      findUnique: jest.fn().mockResolvedValue({ id: 'fb-1' }),
      count: jest.fn().mockResolvedValue(0),
    },
    campaignProduct: { count: jest.fn().mockResolvedValue(0) },
    productViewLog: { deleteMany: jest.fn().mockResolvedValue({ count: 0 }) },
    feedbackLike: {
      findUnique: jest.fn().mockResolvedValue(null),
      create: jest.fn(),
      delete: jest.fn(),
      count: jest.fn().mockResolvedValue(1),
    },
    $executeRaw: jest.fn().mockResolvedValue(0),
    $transaction: jest.fn(),
  };
  // Transação interativa: o callback roda contra o mesmo doble, e o erro dele sai intacto (como no Prisma).
  mock.$transaction.mockImplementation((fn: (tx: typeof mock) => unknown) => fn(mock));
  return mock;
}

type PrismaMock = ReturnType<typeof buildPrismaMock>;

async function createApp(
  prisma: PrismaMock,
  filterProviders: Provider[],
): Promise<INestApplication> {
  const fakeAuthGuard = {
    canActivate: (ctx: import('@nestjs/common').ExecutionContext) => {
      ctx.switchToHttp().getRequest().user = ADMIN;
      return true;
    },
  };

  const moduleRef = await Test.createTestingModule({
    controllers: [
      ProductsController,
      CategoriesController,
      AffiliateLinksController,
      FeedbackController,
      HealthController,
    ],
    providers: [
      ProductsService,
      CategoriesService,
      AffiliateLinksService,
      FeedbackService,
      StatusSubscriptionService,
      { provide: PrismaService, useValue: prisma },
      { provide: NotificationsService, useValue: {} },
      { provide: RedisService, useValue: {} },
      { provide: ConfigService, useValue: { get: jest.fn() } },
      { provide: MailService, useValue: {} },
      { provide: HealthService, useValue: {} },
      {
        provide: PlanAccessService,
        useValue: { assertCanGenerateAffiliateLink: jest.fn().mockResolvedValue(undefined) },
      },
      {
        provide: MarketplaceTagsService,
        useValue: { getDecryptedTag: jest.fn().mockResolvedValue('tag-1') },
      },
      {
        provide: MarketplaceProviderRegistry,
        useValue: {
          marketplaceFor: (_url: string, chosen?: string) => chosen ?? 'MERCADO_LIVRE',
          resolve: () => ({
            generateAffiliateLink: jest
              .fn()
              .mockResolvedValue({ generatedUrl: 'https://example.com/aff' }),
          }),
        },
      },
      { provide: APP_GUARD, useValue: fakeAuthGuard },
      ...filterProviders,
    ],
  })
    .overrideGuard(JwtAuthGuard)
    .useValue(fakeAuthGuard)
    .overrideGuard(RolesGuard)
    .useValue(fakeAuthGuard)
    .compile();

  const app = moduleRef.createNestApplication();
  app.setGlobalPrefix('api/v1', { exclude: ['docs'] });
  app.useGlobalPipes(
    new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true }),
  );
  await app.init();
  return app;
}

describe('GlobalExceptionFilter nas rotas de #86', () => {
  let app: INestApplication;
  let prisma: PrismaMock;

  beforeEach(async () => {
    prisma = buildPrismaMock();
    app = await createApp(prisma, globalExceptionFilterProviders);
  });

  afterEach(async () => {
    await app.close();
  });

  function expectNoPrismaLeak(body: unknown) {
    expect(JSON.stringify(body)).not.toMatch(PRISMA_LEAK);
    // Mesmo formato dos erros de domínio (`NotFoundException` etc.): statusCode + message (+ `error`, o rótulo do Nest).
    expect(Object.keys(body as object)).toEqual(expect.arrayContaining(['statusCode', 'message']));
    expect(typeof (body as { message: unknown }).message).toBe('string');
  }

  it('PUT /products/:id com id inexistente -> 404 (P2025)', async () => {
    prisma.product.update.mockRejectedValue(
      prismaError('P2025', { cause: 'Record to update not found.' }),
    );

    const res = await request(app.getHttpServer())
      .put(`/api/v1/products/${MISSING_ID}`)
      .send({ name: 'Novo nome' });

    expect(res.status).toBe(404);
    expect(res.body.statusCode).toBe(404);
    expectNoPrismaLeak(res.body);
  });

  it('POST /products com categoryId inexistente -> 400 (P2003)', async () => {
    prisma.product.create.mockRejectedValue(
      prismaError('P2003', { field_name: 'Product_categoryId_fkey (index)' }, 'product.create'),
    );

    const res = await request(app.getHttpServer())
      .post('/api/v1/products')
      .send({ name: 'Produto', description: 'Descrição', categoryId: MISSING_ID });

    expect(res.status).toBe(400);
    expect(res.body.statusCode).toBe(400);
    expect(res.body.message).toBe(PRISMA_FOREIGN_KEY_MESSAGE);
    expectNoPrismaLeak(res.body);
  });

  it('DELETE /products/:id com dependentes (Feedback/AffiliateLink/CampaignProduct) -> 409 com mensagem de remoção, não "registro não existe" (P2003)', async () => {
    // Dependente criado depois da contagem do service: a FK barra no delete e o filtro converte.
    prisma.product.findUnique.mockResolvedValue({ id: OTHER_ID, name: 'Produto' });
    prisma.product.delete.mockRejectedValue(
      prismaError('P2003', { field_name: 'Feedback_productId_fkey (index)' }, 'product.delete'),
    );

    const res = await request(app.getHttpServer()).delete(`/api/v1/products/${OTHER_ID}`);

    expect(res.status).toBe(409);
    expect(res.body.message).toBe(PRISMA_FOREIGN_KEY_DELETE_MESSAGE);
    expectNoPrismaLeak(res.body);
  });

  it('PUT /products/:id com categoryId inexistente -> 400 (P2003)', async () => {
    prisma.product.update.mockRejectedValue(
      prismaError('P2003', { field_name: 'Product_categoryId_fkey (index)' }),
    );

    const res = await request(app.getHttpServer())
      .put(`/api/v1/products/${OTHER_ID}`)
      .send({ categoryId: MISSING_ID });

    expect(res.status).toBe(400);
    expectNoPrismaLeak(res.body);
  });

  it('PUT /categories/:id com nome já existente -> 409 (P2002)', async () => {
    prisma.category.findUnique.mockResolvedValue({ id: OTHER_ID });
    prisma.category.update.mockRejectedValue(prismaError('P2002', { target: ['name'] }));

    const res = await request(app.getHttpServer())
      .put(`/api/v1/categories/${OTHER_ID}`)
      .send({ name: 'Eletrônicos' });

    expect(res.status).toBe(409);
    expect(res.body.statusCode).toBe(409);
    expectNoPrismaLeak(res.body);
  });

  it('POST /affiliate-links com productId inexistente -> 404 antes do provedor (#927)', async () => {
    prisma.product.findUnique.mockResolvedValue(null);

    const res = await request(app.getHttpServer()).post('/api/v1/affiliate-links').send({
      marketplace: 'AMAZON',
      productUrl: 'https://www.amazon.com.br/dp/B000000000',
      productId: MISSING_ID,
    });

    expect(res.status).toBe(404);
    expect(res.body.message).toBe('Produto não encontrado');
    expect(prisma.affiliateLink.create).not.toHaveBeenCalled();
  });

  // Corrida: o produto some entre a checagem e o INSERT; o filtro ainda mapeia a FK (P2003) para 400.
  it('POST /affiliate-links com produto removido durante o create -> 400 (P2003)', async () => {
    prisma.product.findUnique.mockResolvedValue({ id: MISSING_ID });
    prisma.affiliateLink.create.mockRejectedValue(
      prismaError('P2003', { field_name: 'AffiliateLink_productId_fkey (index)' }),
    );

    const res = await request(app.getHttpServer()).post('/api/v1/affiliate-links').send({
      marketplace: 'AMAZON',
      productUrl: 'https://www.amazon.com.br/dp/B000000000',
      productId: MISSING_ID,
    });

    expect(res.status).toBe(400);
    expect(res.body.statusCode).toBe(400);
    expectNoPrismaLeak(res.body);
  });

  it('PATCH /status/incidents/:id/resolve com id inexistente -> 404 (P2025)', async () => {
    prisma.statusIncident.update.mockRejectedValue(
      prismaError('P2025', { cause: 'Record to update not found.' }),
    );

    const res = await request(app.getHttpServer()).patch(
      `/api/v1/status/incidents/${MISSING_ID}/resolve`,
    );

    expect(res.status).toBe(404);
    expect(res.body.statusCode).toBe(404);
    expectNoPrismaLeak(res.body);
  });

  it('POST /feedback/:id/like em duas requisições simultâneas: uma vence (200), a outra perde a corrida -> 409 (P2002)', async () => {
    // As duas requisições leem "ainda não curtiu" (findUnique -> null) e as duas
    // tentam criar; o @@unique([userId, feedbackId]) deixa só a primeira passar.
    prisma.feedbackLike.create
      .mockResolvedValueOnce({ id: 'like-1' })
      .mockRejectedValueOnce(prismaError('P2002', { target: ['userId', 'feedbackId'] }));

    const [a, b] = await Promise.all([
      request(app.getHttpServer()).post(`/api/v1/feedback/${MISSING_ID}/like`),
      request(app.getHttpServer()).post(`/api/v1/feedback/${MISSING_ID}/like`),
    ]);

    expect([a.status, b.status].sort()).toEqual([201, 409]);
    const loser = a.status === 409 ? a : b;
    expect(loser.body.statusCode).toBe(409);
    expectNoPrismaLeak(loser.body);
  });
});

/**
 * Regressão (tarefa 3.3): rotas que já lançam `HttpException` de domínio devem
 * responder exatamente o mesmo status e corpo com e sem o filtro global.
 */
describe('GlobalExceptionFilter preserva erros de domínio existentes', () => {
  async function fetchCategoryNotFound(filterProviders: Provider[]) {
    const prisma = buildPrismaMock();
    prisma.category.findUnique.mockResolvedValue(null);
    const app = await createApp(prisma, filterProviders);
    try {
      return await request(app.getHttpServer()).get(`/api/v1/categories/${MISSING_ID}`);
    } finally {
      await app.close();
    }
  }

  it('GET /categories/:id inexistente -> 404 com a mesma mensagem de domínio, com e sem filtro', async () => {
    const without = await fetchCategoryNotFound([]);
    const withFilter = await fetchCategoryNotFound(globalExceptionFilterProviders);

    expect(without.status).toBe(404);
    expect(withFilter.status).toBe(without.status);
    expect(withFilter.body).toEqual(without.body);
    expect(withFilter.body.message).toBe('Categoria não encontrada');
  });

  it('DTO inválido (ValidationPipe) -> 400 com o mesmo corpo, com e sem filtro', async () => {
    async function invalidBody(filterProviders: Provider[]) {
      const app = await createApp(buildPrismaMock(), filterProviders);
      try {
        return await request(app.getHttpServer())
          .post('/api/v1/products')
          .send({ campoInexistente: true });
      } finally {
        await app.close();
      }
    }

    const without = await invalidBody([]);
    const withFilter = await invalidBody(globalExceptionFilterProviders);

    expect(without.status).toBe(400);
    expect(withFilter.status).toBe(400);
    expect(withFilter.body).toEqual(without.body);
  });
});
