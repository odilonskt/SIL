import { INestApplication, ValidationPipe } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import request from 'supertest';
import { RolesGuard } from '../auth/guards/roles.guard';
import { HealthController } from './health.controller';
import { HealthService } from './health.service';
import { StatusSubscriptionService } from './status-subscription.service';

describe('HealthController (HTTP)', () => {
  let app: INestApplication;
  let prisma: { statusSubscriber: Record<string, jest.Mock> };
  let mail: { sendStatusSubscriptionConfirmationEmail: jest.Mock };

  beforeEach(async () => {
    prisma = {
      statusSubscriber: {
        findUnique: jest.fn().mockResolvedValue(null),
        upsert: jest.fn().mockResolvedValue({}),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
    };
    mail = { sendStatusSubscriptionConfirmationEmail: jest.fn().mockResolvedValue(undefined) };
    const moduleRef = await Test.createTestingModule({
      imports: [
        ThrottlerModule.forRoot({
          throttlers: [
            { name: 'default', ttl: 60000, limit: 120 },
            { name: 'api-key', ttl: 60000, limit: 60 },
          ],
        }),
      ],
      controllers: [HealthController],
      providers: [
        { provide: APP_GUARD, useClass: ThrottlerGuard },
        { provide: HealthService, useValue: { check: jest.fn() } },
        {
          provide: StatusSubscriptionService,
          useFactory: () =>
            new StatusSubscriptionService(
              prisma as never,
              mail as never,
              {
                get: (k: string) => (k === 'FRONTEND_URL' ? 'https://app.example.com' : undefined),
              } as never,
            ),
        },
      ],
    })
      .overrideGuard(RolesGuard)
      .useValue({ canActivate: () => true })
      .compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    await app.init();
  });

  afterEach(() => app.close());

  it('GET /status/unsubscribe responde 302 para o frontend sem tocar o banco', async () => {
    const res = await request(app.getHttpServer()).get('/status/unsubscribe?token=a%26b');
    expect(res.status).toBe(302);
    expect(res.headers.location).toBe('https://app.example.com/status/unsubscribe?token=a%26b');
    Object.values(prisma.statusSubscriber).forEach((fn) => expect(fn).not.toHaveBeenCalled());
  });

  it('GET /status/unsubscribe sem token dá 400', async () => {
    await request(app.getHttpServer()).get('/status/unsubscribe').expect(400);
    await request(app.getHttpServer()).get('/status/unsubscribe?token[]=x').expect(400);
  });

  it('sexta chamada a subscribe no minuto dá 429', async () => {
    const codes: number[] = [];
    for (let i = 0; i < 6; i++) {
      const res = await request(app.getHttpServer())
        .post('/status/subscribe')
        .send({ email: `u${i}@x.com` });
      codes.push(res.status);
    }
    expect(codes).toEqual([201, 201, 201, 201, 201, 429]);
  });

  it('confirm com corpo inválido dá 400', async () => {
    const http = request(app.getHttpServer());
    await http.post('/status/confirm').send({}).expect(400);
    await http.post('/status/confirm').send({ token: '' }).expect(400);
    await http.post('/status/confirm').send({ token: 'a', extra: 1 }).expect(400);
    expect(prisma.statusSubscriber.updateMany).not.toHaveBeenCalled();
  });

  it('POST confirm e POST unsubscribe válidos respondem 200', async () => {
    await request(app.getHttpServer()).post('/status/confirm').send({ token: 't' }).expect(200);
    await request(app.getHttpServer()).post('/status/unsubscribe').send({ token: 't' }).expect(200);
    await request(app.getHttpServer()).post('/status/unsubscribe').send({}).expect(400);
  });

  it('/status continua isento dos dois throttlers', () => {
    const keys = Reflect.getMetadataKeys(HealthController.prototype.check);
    expect(keys.some((k: string) => String(k).includes('THROTTLER:SKIP'))).toBe(true);
  });
});
