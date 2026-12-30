import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { NextFunction, Request, Response } from 'express';
import request from 'supertest';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { RedisService } from '../../shared/redis/redis.service';
import { SalesFunnelService } from '../application/sales-funnel.service';
import { SalesFunnelController } from './sales-funnel.controller';

describe('Funil de vendas (rotas)', () => {
  let app: INestApplication;
  const counters = new Map<string, number>();
  const redis = {
    incrementCounter: jest.fn(async (key: string) => {
      counters.set(key, (counters.get(key) ?? 0) + 1);
      return counters.get(key);
    }),
    client: {
      mget: jest.fn(async (keys: string[]) => keys.map((k) => counters.get(k)?.toString() ?? null)),
    },
  };
  const prisma = {
    user: {
      findUnique: jest.fn(async ({ where }: { where: { id: string } }) => ({
        role: where.id === 'admin' ? 'ADMIN' : 'USER',
      })),
    },
    payment: {
      groupBy: jest.fn().mockResolvedValue([
        { status: 'CONFIRMED', _count: { _all: 3 } },
        { status: 'PENDING', _count: { _all: 2 } },
        { status: 'REFUNDED', _count: { _all: 1 } },
      ]),
    },
  };

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [SalesFunnelController],
      providers: [
        SalesFunnelService,
        { provide: PrismaService, useValue: prisma },
        { provide: RedisService, useValue: redis },
      ],
    }).compile();
    app = module.createNestApplication();
    // No lugar do JwtAuthGuard global: o header diz quem é o usuário.
    app.use((req: Request & { user?: unknown }, _res: Response, next: NextFunction) => {
      req.user = { userId: req.headers['x-user'] };
      next();
    });
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true }),
    );
    await app.init();
  });

  afterAll(() => app.close());

  const server = () => app.getHttpServer();

  it('POST /payments/funnel: 204 e soma só o contador do dia, sem dado pessoal na chave', async () => {
    await request(server()).post('/payments/funnel').send({ step: 'pricing_view' }).expect(204);
    await request(server()).post('/payments/funnel').send({ step: 'pricing_view' }).expect(204);

    const today = new Date().toISOString().slice(0, 10);
    expect([...counters]).toEqual([[`funnel:pricing_view:${today}`, 2]]);
  });

  it.each([{ step: 'outro' }, {}, { step: 'pricing_view', userId: 'u1' }])(
    'POST /payments/funnel recusa %j com 400',
    async (body) => {
      await request(server()).post('/payments/funnel').send(body).expect(400);
    },
  );

  it('GET /payments/admin/funnel: não admin recebe 403', async () => {
    await request(server()).get('/payments/admin/funnel').set('x-user', 'comum').expect(403);
    expect(prisma.payment.groupBy).not.toHaveBeenCalled();
  });

  it('GET /payments/admin/funnel: admin vê os contadores e os pagamentos por status', async () => {
    const res = await request(server())
      .get('/payments/admin/funnel?days=7')
      .set('x-user', 'admin')
      .expect(200);

    expect(res.body).toEqual({
      days: 7,
      pricingViews: 2,
      subscribeClicks: 0,
      checkoutsCreated: 6,
      paid: 3,
      pending: 2,
      failed: 0,
      expired: 0,
    });
    expect(redis.client.mget.mock.calls[0][0]).toHaveLength(7);
  });

  it.each(['0', '91', 'abc'])('days=%s: 400', async (days) => {
    await request(server())
      .get(`/payments/admin/funnel?days=${days}`)
      .set('x-user', 'admin')
      .expect(400);
  });
});
