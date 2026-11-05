import { Controller, Get, Ip, Post, Req } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { Throttle, ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import type { Request } from 'express';
import request from 'supertest';
import { applyTrustProxy } from './trust-proxy';

@Controller('ip')
class IpController {
  @Get('req')
  fromReq(@Req() req: Request) {
    return { ip: req.ip };
  }

  @Get('decorator')
  fromDecorator(@Ip() ip: string) {
    return { ip };
  }

  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @Post('limited')
  limited() {
    return { ok: true };
  }
}

async function createApp(hops: number): Promise<NestExpressApplication> {
  const moduleRef = await Test.createTestingModule({
    imports: [
      ThrottlerModule.forRoot({ throttlers: [{ name: 'default', ttl: 60000, limit: 120 }] }),
    ],
    controllers: [IpController],
    providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
  }).compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>();
  applyTrustProxy(app, hops);
  await app.init();
  return app;
}

describe('trust proxy (TRUST_PROXY_HOPS)', () => {
  let app: NestExpressApplication;

  afterEach(async () => {
    await app.close();
  });

  const LOOPBACK = /^(::1|(::ffff:)?127\.0\.0\.1)$/;

  describe.each([
    ['req.ip', '/ip/req'],
    ['@Ip()', '/ip/decorator'],
  ])('%s', (_name, path) => {
    it.each([
      [1, '203.0.113.7', '203.0.113.7'],
      [1, '198.51.100.9, 203.0.113.7', '203.0.113.7'],
      [2, '203.0.113.7, 10.0.0.2', '203.0.113.7'],
    ])('hops=%s com X-Forwarded-For "%s" devolve %s', async (hops, xff, expected) => {
      app = await createApp(hops);
      const res = await request(app.getHttpServer()).get(path).set('X-Forwarded-For', xff);
      expect(res.body.ip).toBe(expected);
    });

    it('hops=0 ignora X-Forwarded-For forjado e devolve o loopback', async () => {
      app = await createApp(0);
      const res = await request(app.getHttpServer()).get(path).set('X-Forwarded-For', '1.2.3.4');
      expect(res.body.ip).toMatch(LOOPBACK);
    });
  });

  describe('rate limit por IP', () => {
    const post = (xff: string) =>
      request(app.getHttpServer()).post('/ip/limited').set('X-Forwarded-For', xff);

    it('hops=1: o excesso do cliente A não bloqueia o cliente B', async () => {
      app = await createApp(1);
      const statuses: number[] = [];
      for (let i = 0; i < 6; i++) statuses.push((await post('203.0.113.7')).status);
      expect(statuses.slice(0, 5)).toEqual([201, 201, 201, 201, 201]);
      expect(statuses[5]).toBe(429);
      expect((await post('203.0.113.8')).status).not.toBe(429);
    });

    it('hops=0: forjar X-Forwarded-For não ganha balde novo (sexta chamada dá 429)', async () => {
      app = await createApp(0);
      const statuses: number[] = [];
      for (let i = 1; i <= 6; i++) statuses.push((await post(`203.0.113.${i}`)).status);
      expect(statuses[5]).toBe(429);
    });
  });
});
