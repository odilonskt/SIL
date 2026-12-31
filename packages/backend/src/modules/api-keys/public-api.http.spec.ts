import { INestApplication, NotFoundException, ValidationPipe } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import request from 'supertest';
import { AffiliateLinksService } from '../affiliate-links/affiliate-links.service';
import { PublicAffiliateLinksController } from '../affiliate-links/public-affiliate-links.controller';
import { AnalyticsService } from '../analytics/analytics.service';
import { PublicAnalyticsController } from '../analytics/public-analytics.controller';
import { ProductsService } from '../products/products.service';
import { PublicProductsController } from '../products/public-products.controller';
import { PlanAccessService } from '../shared/plan-access/plan-access.service';
import { PrismaService } from '../shared/prisma/prisma.service';
import { ApiKeyThrottlerGuard } from './guards/api-key-throttler.guard';
import { ApiKeyGuard } from './guards/api-key.guard';
import { ApiKeyAuditInterceptor } from './interceptors/api-key-audit.interceptor';
import { ApiKeyUsageLogService } from './services/api-key-usage-log.service';
import { hashApiKey } from './utils/hash-api-key';

// Contrato HTTP da superfície pública por chave (spec affiliate-public-api),
// com ApiKeyGuard, ApiKeyThrottlerGuard, ApiKeyAuditInterceptor, o
// ThrottlerGuard global e o ValidationPipe global REAIS, sobre um app Nest de
// verdade. O que é simulado: o Prisma (sem Postgres) e o storage do throttler
// (memória em vez de Redis). A checagem contra banco/Redis reais fica para a
// verificação integrada (tasks 5.x).

interface FakeKey {
  id: string;
  userId: string;
  revokedAt: Date | null;
  expiresAt: Date | null;
  user: {
    isActive: boolean;
    subscription: {
      status: string;
      plan: { apiEnabled: boolean; maxApiRequestsPerMonth: number | null };
    } | null;
  };
}

const ACTIVE_PLAN = { status: 'ACTIVE', plan: { apiEnabled: true, maxApiRequestsPerMonth: null } };

function fakeKey(id: string, overrides: Partial<FakeKey> = {}): FakeKey {
  return {
    id,
    userId: `owner-of-${id}`,
    revokedAt: null,
    expiresAt: null,
    user: { isActive: true, subscription: ACTIVE_PLAN },
    ...overrides,
  };
}

const RAW = {
  valid: 'ak_live_valid',
  throttled: 'ak_live_throttled',
  revoked: 'ak_live_revoked',
  expired: 'ak_live_expired',
  noApiPlan: 'ak_live_noapiplan',
  inactiveSub: 'ak_live_inactivesub',
  quotaExhausted: 'ak_live_quota',
  quotaSibling: 'ak_live_quota_outra',
  unknown: 'ak_live_doesnotexist',
};

const KEYS: Record<string, FakeKey> = {
  [hashApiKey(RAW.valid)]: fakeKey('valid'),
  [hashApiKey(RAW.throttled)]: fakeKey('throttled'),
  [hashApiKey(RAW.revoked)]: fakeKey('revoked', { revokedAt: new Date('2026-01-01') }),
  [hashApiKey(RAW.expired)]: fakeKey('expired', { expiresAt: new Date('2020-01-01') }),
  [hashApiKey(RAW.noApiPlan)]: fakeKey('noapi', {
    user: {
      isActive: true,
      subscription: { status: 'ACTIVE', plan: { apiEnabled: false, maxApiRequestsPerMonth: null } },
    },
  }),
  [hashApiKey(RAW.inactiveSub)]: fakeKey('inactive', {
    user: { isActive: true, subscription: { ...ACTIVE_PLAN, status: 'CANCELED' } },
  }),
  [hashApiKey(RAW.quotaExhausted)]: fakeKey('quota', {
    user: {
      isActive: true,
      subscription: { status: 'ACTIVE', plan: { apiEnabled: true, maxApiRequestsPerMonth: 5 } },
    },
  }),
};
// Segunda chave do mesmo dono, para a cota ser da conta.
KEYS[hashApiKey(RAW.quotaSibling)] = {
  ...KEYS[hashApiKey(RAW.quotaExhausted)],
  id: 'quota-outra',
};

// ApiKeyGuard não consulta mais Subscription/Plan: delega a PlanAccessService.
// Deriva a resposta de hasApiAccess por userId a partir dos mesmos dados de
// KEYS, pra manter uma única fonte de verdade dos cenários deste spec.
function deriveAccess(subscription: FakeKey['user']['subscription']): {
  hasAccess: boolean;
  maxApiRequestsPerMonth: number | null;
} {
  if (!subscription) {
    return { hasAccess: false, maxApiRequestsPerMonth: null };
  }
  return {
    hasAccess: subscription.status === 'ACTIVE' && subscription.plan.apiEnabled,
    maxApiRequestsPerMonth: subscription.plan.maxApiRequestsPerMonth,
  };
}

const ACCESS_BY_USER_ID: Record<
  string,
  { hasAccess: boolean; maxApiRequestsPerMonth: number | null }
> = Object.fromEntries(
  Object.values(KEYS).map((key) => [key.userId, deriveAccess(key.user.subscription)]),
);

const VALID_UUID = '11111111-1111-4111-8111-111111111111';

const GET_ROUTES = [
  '/api/v1/public-api/products',
  `/api/v1/public-api/products/${VALID_UUID}`,
  '/api/v1/public-api/products/random',
  '/api/v1/public-api/affiliate-links',
  '/api/v1/public-api/analytics/stats',
  '/api/v1/public-api/analytics/clicks-by-marketplace',
  '/api/v1/public-api/analytics/top-products',
  '/api/v1/public-api/analytics/affiliate-links',
];

describe('public-api: contrato HTTP de autenticação por chave', () => {
  let app: INestApplication;
  let prisma: {
    apiKey: { findUnique: jest.Mock; update: jest.Mock };
    apiKeyRequestLog: { count: jest.Mock; create: jest.Mock };
  };
  let products: {
    findAll: jest.Mock;
    findRandomApproved: jest.Mock;
    findApprovedSummary: jest.Mock;
  };
  let links: { findAll: jest.Mock };
  let analytics: {
    getUserStats: jest.Mock;
    getUserClicksByMarketplace: jest.Mock;
    getUserTopProducts: jest.Mock;
    getAffiliateLinkAnalytics: jest.Mock;
  };
  let planAccess: { hasApiAccess: jest.Mock };

  const allServiceMocks = (): jest.Mock[] => [
    ...Object.values(products),
    ...Object.values(links),
    ...Object.values(analytics),
  ];

  beforeEach(async () => {
    prisma = {
      apiKey: {
        findUnique: jest.fn(({ where }: { where: { keyHash: string } }) =>
          Promise.resolve(KEYS[where.keyHash] ?? null),
        ),
        update: jest.fn().mockResolvedValue({}),
      },
      apiKeyRequestLog: {
        count: jest.fn(({ where }: { where: { apiKey: { userId: string } } }) =>
          Promise.resolve(where.apiKey.userId === 'owner-of-quota' ? 5 : 0),
        ),
        create: jest.fn().mockResolvedValue({}),
      },
    };
    products = {
      findAll: jest
        .fn()
        .mockResolvedValue({ products: [], meta: { total: 0, page: 1, limit: 10, totalPages: 0 } }),
      findRandomApproved: jest.fn().mockResolvedValue({ id: VALID_UUID }),
      findApprovedSummary: jest.fn().mockResolvedValue({ id: VALID_UUID }),
    };
    links = { findAll: jest.fn().mockResolvedValue([]) };
    analytics = {
      getUserStats: jest.fn().mockResolvedValue({ totalLinks: 0 }),
      getUserClicksByMarketplace: jest.fn().mockResolvedValue([]),
      getUserTopProducts: jest.fn().mockResolvedValue([]),
      getAffiliateLinkAnalytics: jest
        .fn()
        .mockResolvedValue({ totalLinks: 0, totalClicks: 0, links: [] }),
    };
    planAccess = {
      hasApiAccess: jest.fn((userId: string) =>
        Promise.resolve(
          ACCESS_BY_USER_ID[userId] ?? { hasAccess: false, maxApiRequestsPerMonth: null },
        ),
      ),
    };

    const moduleRef = await Test.createTestingModule({
      imports: [
        // Mesmos dois throttlers nomeados do app.module.ts (storage em memória).
        ThrottlerModule.forRoot({
          throttlers: [
            { name: 'default', ttl: 60000, limit: 120 },
            { name: 'api-key', ttl: 60000, limit: 60 },
          ],
        }),
      ],
      controllers: [
        PublicProductsController,
        PublicAffiliateLinksController,
        PublicAnalyticsController,
      ],
      providers: [
        { provide: APP_GUARD, useClass: ThrottlerGuard },
        ApiKeyGuard,
        ApiKeyThrottlerGuard,
        ApiKeyAuditInterceptor,
        ApiKeyUsageLogService,
        { provide: PrismaService, useValue: prisma },
        { provide: PlanAccessService, useValue: planAccess },
        { provide: ProductsService, useValue: products },
        { provide: AffiliateLinksService, useValue: links },
        { provide: AnalyticsService, useValue: analytics },
      ],
    }).compile();

    const nestApp = moduleRef.createNestApplication<NestExpressApplication>();
    // Permite simular IPs diferentes via X-Forwarded-For no teste de limite por chave.
    nestApp.set('trust proxy', true);
    nestApp.setGlobalPrefix('api/v1');
    // Mesma configuração do ValidationPipe global de src/main.ts.
    nestApp.useGlobalPipes(
      new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true }),
    );
    await nestApp.init();
    app = nestApp;
  });

  afterEach(async () => {
    await app.close();
  });

  const http = () => request(app.getHttpServer());

  it.each(GET_ROUTES)('chave válida no header -> 200 em %s', async (route) => {
    const res = await http().get(route).set('X-API-Key', RAW.valid);
    expect(res.status).toBe(200);
  });

  it.each(GET_ROUTES)(
    'sem header X-API-Key -> 401 e nenhum service chamado em %s',
    async (route) => {
      const res = await http().get(route);
      expect(res.status).toBe(401);
      allServiceMocks().forEach((mock) => expect(mock).not.toHaveBeenCalled());
    },
  );

  it.each(
    GET_ROUTES.flatMap((route) => [
      [route, 'api_key'],
      [route, 'apiKey'],
    ]),
  )('chave na query string -> 401 mesmo com header válido em %s (?%s=)', async (route, param) => {
    const sep = route.includes('?') ? '&' : '?';
    const res = await http().get(`${route}${sep}${param}=${RAW.valid}`).set('X-API-Key', RAW.valid);
    expect(res.status).toBe(401);
    expect(prisma.apiKey.findUnique).not.toHaveBeenCalled();
    allServiceMocks().forEach((mock) => expect(mock).not.toHaveBeenCalled());
  });

  it.each(GET_ROUTES)(
    'chave revogada, expirada ou inexistente -> 401 com a mesma mensagem em %s',
    async (route) => {
      const responses = await Promise.all(
        [RAW.revoked, RAW.expired, RAW.unknown].map((key) =>
          http().get(route).set('X-API-Key', key),
        ),
      );
      responses.forEach((res) => expect(res.status).toBe(401));
      const bodies = responses.map((res) => JSON.stringify(res.body));
      expect(new Set(bodies).size).toBe(1);
      allServiceMocks().forEach((mock) => expect(mock).not.toHaveBeenCalled());
    },
  );

  it.each(
    GET_ROUTES.flatMap((route) => [
      [route, 'noApiPlan'],
      [route, 'inactiveSub'],
    ]),
  )('plano sem API / assinatura inativa -> 403 em %s (%s)', async (route, keyName) => {
    const res = await http()
      .get(route)
      .set('X-API-Key', RAW[keyName as keyof typeof RAW]);
    expect(res.status).toBe(403);
    allServiceMocks().forEach((mock) => expect(mock).not.toHaveBeenCalled());
  });

  it.each(GET_ROUTES)('cota mensal esgotada -> 403 em %s', async (route) => {
    const res = await http().get(route).set('X-API-Key', RAW.quotaExhausted);
    expect(res.status).toBe(403);
    allServiceMocks().forEach((mock) => expect(mock).not.toHaveBeenCalled());
  });

  it('outra chave da mesma conta não zera a cota -> 403', async () => {
    const res = await http().get(GET_ROUTES[0]).set('X-API-Key', RAW.quotaSibling);
    expect(res.status).toBe(403);
  });

  it.each(
    GET_ROUTES.flatMap((route) =>
      (['post', 'put', 'patch', 'delete'] as const).map((method) => [method, route] as const),
    ),
  )('%s %s -> 404 (rota só existe como GET), nada é chamado', async (method, route) => {
    const res = await http()[method](route).set('X-API-Key', RAW.valid).send({ userId: 'x' });
    expect(res.status).toBe(404);
    allServiceMocks().forEach((mock) => expect(mock).not.toHaveBeenCalled());
  });

  it('userId na query é ignorado (não dá 400 do forbidNonWhitelisted) e o dono vem da chave', async () => {
    const owner = 'owner-of-valid';
    const cases: [string, jest.Mock][] = [
      ['/api/v1/public-api/affiliate-links', links.findAll],
      ['/api/v1/public-api/analytics/stats', analytics.getUserStats],
      ['/api/v1/public-api/analytics/clicks-by-marketplace', analytics.getUserClicksByMarketplace],
      ['/api/v1/public-api/analytics/top-products', analytics.getUserTopProducts],
      ['/api/v1/public-api/analytics/affiliate-links', analytics.getAffiliateLinkAnalytics],
    ];

    for (const [route, mock] of cases) {
      const res = await http().get(`${route}?userId=victim-2`).set('X-API-Key', RAW.valid);
      expect(res.status).toBe(200);
      expect(mock).toHaveBeenCalledWith(owner);
      expect(mock).not.toHaveBeenCalledWith('victim-2');
    }
  });

  it('GET public-api/products limita o limit a 50 e trata limit=abc / parâmetros extras sem 400', async () => {
    await http()
      .get('/api/v1/public-api/products?limit=500&page=2')
      .set('X-API-Key', RAW.valid)
      .expect(200);
    expect(products.findAll).toHaveBeenLastCalledWith(2, 50, undefined, undefined);

    await http()
      .get('/api/v1/public-api/products?limit=abc&userId=x&category=c1&search=fone')
      .set('X-API-Key', RAW.valid)
      .expect(200);
    expect(products.findAll).toHaveBeenLastCalledWith(1, 10, 'c1', 'fone');
  });

  it('GET public-api/products/random não é capturado por :id', async () => {
    await http().get('/api/v1/public-api/products/random').set('X-API-Key', RAW.valid).expect(200);
    expect(products.findRandomApproved).toHaveBeenCalled();
    expect(products.findApprovedSummary).not.toHaveBeenCalled();
  });

  it('GET public-api/products/:id com id que não é uuid -> 400 sem consultar o service', async () => {
    await http()
      .get('/api/v1/public-api/products/not-a-uuid')
      .set('X-API-Key', RAW.valid)
      .expect(400);
    expect(products.findApprovedSummary).not.toHaveBeenCalled();
  });

  it('requisição atendida é registrada no log de uso da chave', async () => {
    await http().get('/api/v1/public-api/analytics/stats').set('X-API-Key', RAW.valid).expect(200);
    expect(prisma.apiKeyRequestLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        apiKeyId: 'valid',
        endpoint: 'GET /api/v1/public-api/analytics/stats',
        statusCode: 200,
      }) as unknown,
    });
  });

  it('limite por minuto é por chave: a 61a requisição da mesma chave, de IPs diferentes, recebe 429', async () => {
    const route = '/api/v1/public-api/analytics/stats';
    for (let i = 0; i < 60; i += 1) {
      await http()
        .get(route)
        .set('X-API-Key', RAW.throttled)
        .set('X-Forwarded-For', `10.0.0.${i + 1}`)
        .expect(200);
    }
    const res = await http()
      .get(route)
      .set('X-API-Key', RAW.throttled)
      .set('X-Forwarded-For', '10.0.1.1');
    expect(res.status).toBe(429);
    // A recusa 429 de uma chave identificada entra no log de uso da chave.
    expect(prisma.apiKeyRequestLog.create).toHaveBeenLastCalledWith({
      data: expect.objectContaining({
        apiKeyId: 'throttled',
        endpoint: `GET ${route}`,
        statusCode: 429,
      }) as unknown,
    });
  });

  describe('log de uso da chave para recusas depois da autenticação', () => {
    const route = '/api/v1/public-api/analytics/stats';

    it.each([
      ['plano sem API', RAW.noApiPlan, 'noapi'],
      ['assinatura inativa', RAW.inactiveSub, 'inactive'],
      ['cota mensal esgotada', RAW.quotaExhausted, 'quota'],
    ])('403 (%s) grava ApiKeyRequestLog com status 403', async (_label, key, apiKeyId) => {
      await http().get(route).set('X-API-Key', key).expect(403);

      expect(prisma.apiKeyRequestLog.create).toHaveBeenCalledTimes(1);
      expect(prisma.apiKeyRequestLog.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          apiKeyId,
          endpoint: `GET ${route}`,
          statusCode: 403,
        }) as unknown,
      });
    });

    it.each([
      ['sem header', undefined, ''],
      ['revogada', RAW.revoked, ''],
      ['expirada', RAW.expired, ''],
      ['inexistente', RAW.unknown, ''],
      ['chave na query', RAW.valid, `?api_key=${RAW.valid}`],
    ])('401 (%s) não grava nada (nenhuma chave identificada)', async (_label, key, query) => {
      const req = http().get(`${route}${query}`);
      const res = await (key ? req.set('X-API-Key', key) : req);

      expect(res.status).toBe(401);
      expect(prisma.apiKeyRequestLog.create).not.toHaveBeenCalled();
    });

    it('exceção lançada no handler (404 de produto) continua registrada pelo interceptor com o status dela', async () => {
      products.findApprovedSummary.mockRejectedValue(
        new NotFoundException('Produto não encontrado'),
      );

      await http()
        .get(`/api/v1/public-api/products/${VALID_UUID}`)
        .set('X-API-Key', RAW.valid)
        .expect(404);

      expect(prisma.apiKeyRequestLog.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ apiKeyId: 'valid', statusCode: 404 }) as unknown,
      });
    });

    it('falha ao gravar o log não muda a resposta (403 continua 403, 200 continua 200)', async () => {
      prisma.apiKeyRequestLog.create.mockRejectedValue(new Error('db down'));

      await http().get(route).set('X-API-Key', RAW.noApiPlan).expect(403);
      await http().get(route).set('X-API-Key', RAW.valid).expect(200);

      expect(prisma.apiKeyRequestLog.create).toHaveBeenCalledTimes(2);
    });
  });
});
