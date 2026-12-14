import { Controller, Get } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import request from 'supertest';
import { globalExceptionFilterProviders } from '../modules/shared/filters/global-exception.filter';
import { THROTTLER_ERROR_MESSAGE } from './throttler-message';

@Controller('limitada')
class LimitedController {
  @Get()
  get() {
    return { ok: true };
  }
}

describe('mensagem do 429 do rate limit (#967)', () => {
  let app: NestExpressApplication;

  beforeEach(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [
        ThrottlerModule.forRoot({
          throttlers: [{ name: 'default', ttl: 60000, limit: 1 }],
          errorMessage: THROTTLER_ERROR_MESSAGE,
        }),
      ],
      controllers: [LimitedController],
      providers: [
        { provide: APP_GUARD, useClass: ThrottlerGuard },
        ...globalExceptionFilterProviders,
      ],
    }).compile();
    app = moduleRef.createNestApplication<NestExpressApplication>();
    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  it('responde 429 em português, sem o nome da exceção, e com Retry-After', async () => {
    await request(app.getHttpServer()).get('/limitada').expect(200);
    const res = await request(app.getHttpServer()).get('/limitada');

    expect(res.status).toBe(429);
    expect(res.body.statusCode).toBe(429);
    expect(res.body.message).toBe(THROTTLER_ERROR_MESSAGE);
    expect(JSON.stringify(res.body)).not.toMatch(/ThrottlerException|Too Many Requests/);
    expect(Number(res.headers['retry-after'])).toBeGreaterThan(0);
  });

  it('a mensagem não promete um tempo fixo nem cita termo técnico', () => {
    expect(THROTTLER_ERROR_MESSAGE).not.toMatch(/minuto|segundo|throttl|exception|429/i);
  });
});
