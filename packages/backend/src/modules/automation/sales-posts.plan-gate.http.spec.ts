import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { PassportModule } from '@nestjs/passport';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import { sign } from 'jsonwebtoken';
import request from 'supertest';
import { AuthService } from '../auth/auth.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { JwtStrategy } from '../auth/strategies/jwt.strategy';
import { PlanAccessService } from '../shared/plan-access/plan-access.service';
import { PrismaService } from '../shared/prisma/prisma.service';
import { PlanFeatureGuard } from './guards/plan-feature.guard';
import { SalesPostsController } from './sales-posts.controller';
import { SalesPostsService } from './sales-posts.service';

// Quem tenta usar o serviço principal (publicar) pelo HTTP: login e plano com automação (BR-PUB-003, BR-PAY-014).
// Cadeia REAL: cookie-parser, JwtAuthGuard global, JwtStrategy (assinatura e validade do token), PlanFeatureGuard,
// PlanAccessService e o SalesPostsController. Simulados, por não haver Postgres: a leitura de Subscription e a
// consulta de sessão (AuthService.isSessionActive). O SalesPostsService também é falso: o que se prova aqui é se o
// pedido CHEGA ou não a ele.

const SECRET = 'segredo-de-teste-com-pelo-menos-32-caracteres';
const DAY_MS = 86_400_000;

interface FakeSubscription {
  status: string;
  expiresAt: Date | null;
  plan: { automaticModeEnabled: boolean };
}

const SUBSCRIPTIONS: Record<string, FakeSubscription | null> = {
  'sem-assinatura': null,
  'assinatura-cancelada': {
    status: 'CANCELED',
    expiresAt: null,
    plan: { automaticModeEnabled: true },
  },
  'assinatura-vencida': {
    status: 'ACTIVE',
    expiresAt: new Date(Date.now() - DAY_MS),
    plan: { automaticModeEnabled: true },
  },
  'plano-sem-automacao': {
    status: 'ACTIVE',
    expiresAt: null,
    plan: { automaticModeEnabled: false },
  },
  'plano-pago-com-validade': {
    status: 'ACTIVE',
    expiresAt: new Date(Date.now() + DAY_MS),
    plan: { automaticModeEnabled: true },
  },
  'plano-pago-sem-validade': {
    status: 'ACTIVE',
    expiresAt: null,
    plan: { automaticModeEnabled: true },
  },
};

const DENIED = [
  'sem-assinatura',
  'assinatura-cancelada',
  'assinatura-vencida',
  'plano-sem-automacao',
] as const;
const ALLOWED = ['plano-pago-com-validade', 'plano-pago-sem-validade'] as const;

interface Route {
  name: string;
  method: 'get' | 'post' | 'patch';
  path: string;
  handler: string;
}

const ROUTES: Route[] = [
  { name: 'criar post', method: 'post', path: '/automation/posts', handler: 'create' },
  { name: 'listar posts', method: 'get', path: '/automation/posts', handler: 'findAll' },
  { name: 'ver post', method: 'get', path: '/automation/posts/post-1', handler: 'findOne' },
  {
    name: 'aprovar post',
    method: 'patch',
    path: '/automation/posts/post-1/approve',
    handler: 'approve',
  },
  {
    name: 'rejeitar post',
    method: 'patch',
    path: '/automation/posts/post-1/reject',
    handler: 'reject',
  },
  {
    name: 'confirmar envio assistido',
    method: 'post',
    path: '/automation/posts/post-1/targets/target-1/confirm-sent',
    handler: 'confirmAssistedSent',
  },
];

function tokenFor(userId: string, options: { secret?: string; expiresIn?: string | number } = {}) {
  return sign(
    { sub: userId, email: 'u@example.test', role: 'USER', name: 'u' },
    options.secret ?? SECRET,
    {
      expiresIn: options.expiresIn ?? '1h',
    } as Parameters<typeof sign>[2],
  );
}

describe('serviço principal: publicar exige login e plano com automação (HTTP)', () => {
  let app: INestApplication;
  let salesPosts: Record<string, jest.Mock>;
  let auth: { isSessionActive: jest.Mock };

  beforeAll(async () => {
    salesPosts = {
      create: jest.fn(),
      findAll: jest.fn(),
      findOne: jest.fn(),
      approve: jest.fn(),
      reject: jest.fn(),
      confirmAssistedSent: jest.fn(),
      getPublicFeed: jest.fn(),
      findAllLogsForAdmin: jest.fn(),
    };
    auth = { isSessionActive: jest.fn().mockResolvedValue(true) };
    const prisma = {
      subscription: {
        findUnique: jest.fn(({ where }: { where: { userId: string } }) =>
          Promise.resolve(SUBSCRIPTIONS[where.userId] ?? null),
        ),
      },
      user: { findUnique: jest.fn().mockResolvedValue(null) },
    };
    const config = {
      get: jest.fn((key: string, fallback?: unknown) => (key === 'JWT_SECRET' ? SECRET : fallback)),
    };

    const moduleRef = await Test.createTestingModule({
      imports: [PassportModule],
      controllers: [SalesPostsController],
      providers: [
        JwtStrategy,
        PlanFeatureGuard,
        RolesGuard,
        PlanAccessService,
        { provide: APP_GUARD, useClass: JwtAuthGuard },
        { provide: ConfigService, useValue: config },
        { provide: AuthService, useValue: auth },
        { provide: PrismaService, useValue: prisma },
        { provide: SalesPostsService, useValue: salesPosts },
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    app.use(cookieParser());
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    for (const fn of Object.values(salesPosts)) {
      fn.mockReset().mockResolvedValue({ ok: true });
    }
    auth.isSessionActive.mockReset().mockResolvedValue(true);
  });

  function call(route: Route, cookie?: string) {
    const agent = request(app.getHttpServer());
    const req =
      route.method === 'post'
        ? agent.post(route.path).send({ message: 'Oferta de teste' })
        : route.method === 'get'
          ? agent.get(route.path)
          : agent.patch(route.path);
    return cookie ? req.set('Cookie', cookie) : req;
  }

  describe.each(ROUTES)('$name ($method $path)', (route) => {
    it('sem cookie de sessão: 401 e o pedido não chega ao service', async () => {
      const res = await call(route);

      expect(res.status).toBe(401);
      expect(salesPosts[route.handler]).not.toHaveBeenCalled();
    });

    it.each(DENIED)('%s: 403 citando o plano, e o pedido não chega ao service', async (userId) => {
      const res = await call(route, `access_token=${tokenFor(userId)}`);

      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/Profissional e Agência/);
      expect(salesPosts[route.handler]).not.toHaveBeenCalled();
    });

    it.each(ALLOWED)('%s: passa pelo login e pelo plano e chega ao service', async (userId) => {
      const res = await call(route, `access_token=${tokenFor(userId)}`);

      expect([200, 201]).toContain(res.status);
      expect(salesPosts[route.handler]).toHaveBeenCalledTimes(1);
      expect(salesPosts[route.handler].mock.calls[0][0]).toBe(userId);
    });
  });

  describe('login inválido nunca chega nem à checagem de plano', () => {
    it('token assinado com outro segredo: 401, mesmo para quem teria plano', async () => {
      const forged = tokenFor('plano-pago-com-validade', {
        secret: 'outro-segredo-qualquer-0123456789ab',
      });

      const res = await call(ROUTES[0], `access_token=${forged}`);

      expect(res.status).toBe(401);
      expect(salesPosts.create).not.toHaveBeenCalled();
    });

    it('token expirado: 401', async () => {
      const expired = tokenFor('plano-pago-com-validade', { expiresIn: -60 });

      const res = await call(ROUTES[0], `access_token=${expired}`);

      expect(res.status).toBe(401);
      expect(salesPosts.create).not.toHaveBeenCalled();
    });

    it('sessão revogada (logout): 401 mesmo com token válido e plano pago', async () => {
      auth.isSessionActive.mockResolvedValue(false);

      const res = await call(ROUTES[0], `access_token=${tokenFor('plano-pago-com-validade')}`);

      expect(res.status).toBe(401);
      expect(salesPosts.create).not.toHaveBeenCalled();
    });

    it('lixo no cookie: 401', async () => {
      const res = await call(ROUTES[0], 'access_token=isto.nao.e-um-jwt');

      expect(res.status).toBe(401);
      expect(salesPosts.create).not.toHaveBeenCalled();
    });
  });

  it('o feed público continua público: sem login e sem plano', async () => {
    const res = await request(app.getHttpServer()).get('/automation/posts/feed/public');

    expect(res.status).toBe(200);
    expect(salesPosts.getPublicFeed).toHaveBeenCalledTimes(1);
  });

  it('a recusa por plano não consulta o service nem para a rota de listagem (nenhum dado vaza)', async () => {
    const res = await call(ROUTES[1], `access_token=${tokenFor('plano-sem-automacao')}`);

    expect(res.status).toBe(403);
    expect(res.body).not.toHaveProperty('ok');
    expect(salesPosts.findAll).not.toHaveBeenCalled();
  });
});
