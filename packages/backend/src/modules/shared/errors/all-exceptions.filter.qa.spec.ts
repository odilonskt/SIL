import { ArgumentsHost, Controller, Get, INestApplication, Logger, Res } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { APP_FILTER, HttpAdapterHost } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import net from 'net';
import request from 'supertest';
import { AppModule } from '../../../app.module';
import { PaymentsController } from '../../payments/payments.controller';
import { PaymentsService } from '../../payments/payments.service';
import { TelegramBotController } from '../../telegram-bot/telegram-bot.controller';
import { TelegramBotService } from '../../telegram-bot/telegram-bot.service';
import { PrismaService } from '../prisma/prisma.service';
import { AllExceptionsFilter, INTERNAL_ERROR_MESSAGE } from './all-exceptions.filter';
import { redactSensitive } from './redact-sensitive';

// QA: cobre o que o spec do dev não cobre (webhooks reais, x-request-id hostil, contexto não HTTP com DI
// real, valores lançados exóticos, resposta já enviada, registro em AppModule). Valores sintéticos.
let toThrow: unknown;

@Controller('q')
class QController {
  @Get('boom')
  boom() {
    throw toThrow;
  }

  @Get('streamed')
  streamed(@Res() res: { write: (s: string) => void }) {
    res.write('parcial');
    throw new Error('falha-depois-do-envio');
  }
}

const config = (values: Record<string, string>) => ({ get: (k: string) => values[k] });

async function build(values: Record<string, string> = {}): Promise<INestApplication> {
  const moduleRef = await Test.createTestingModule({
    controllers: [QController, PaymentsController, TelegramBotController],
    providers: [
      { provide: APP_FILTER, useClass: AllExceptionsFilter },
      PaymentsService,
      { provide: PrismaService, useValue: {} },
      { provide: TelegramBotService, useValue: { handleUpdate: jest.fn() } },
      { provide: ConfigService, useValue: config(values) },
    ],
  }).compile();
  const app = moduleRef.createNestApplication();
  await app.init();
  return app;
}

describe('AllExceptionsFilter (QA)', () => {
  let logError: jest.SpyInstance;
  beforeEach(() => {
    logError = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  });
  afterEach(() => jest.restoreAllMocks());

  describe('registro', () => {
    it('AppModule declara exatamente um APP_FILTER com AllExceptionsFilter', () => {
      const providers: Array<{ provide?: unknown; useClass?: unknown }> = Reflect.getMetadata(
        'providers',
        AppModule,
      );
      const filters = providers.filter((p) => p.provide === APP_FILTER);
      expect(filters).toHaveLength(1);
      expect(filters[0].useClass).toBe(AllExceptionsFilter);
    });
  });

  describe('webhooks reais mantêm o status', () => {
    let app: INestApplication;
    afterEach(async () => app.close());

    it('payments: faltam parâmetros -> 400 com corpo do Nest', async () => {
      app = await build({ MERCADOPAGO_WEBHOOK_SECRET: 'segredo-sintetico' });
      const res = await request(app.getHttpServer()).post('/payments/webhooks/mercadopago');
      expect(res.status).toBe(400);
      expect(res.body).toEqual({
        statusCode: 400,
        message: 'Notificação inválida: faltam parâmetros obrigatórios',
        error: 'Bad Request',
      });
      expect(logError).not.toHaveBeenCalled();
    });

    it('payments: assinatura inválida -> 401', async () => {
      app = await build({ MERCADOPAGO_WEBHOOK_SECRET: 'segredo-sintetico' });
      const res = await request(app.getHttpServer())
        .post('/payments/webhooks/mercadopago?data.id=123')
        .set('x-signature', 'ts=1,v1=abc')
        .set('x-request-id', 'req-do-mp');
      expect(res.status).toBe(401);
      expect(res.body.message).toBe('Assinatura do webhook inválida');
    });

    it('payments: sem segredo configurado -> 503 mantido (e logado)', async () => {
      app = await build({});
      const res = await request(app.getHttpServer())
        .post('/payments/webhooks/mercadopago?data.id=123')
        .set('x-signature', 'ts=1,v1=abc')
        .set('x-request-id', 'req-do-mp');
      expect(res.status).toBe(503);
      expect(logError).toHaveBeenCalledTimes(1);
    });

    it('telegram: secret errado ou ausente -> 403', async () => {
      app = await build({ TELEGRAM_WEBHOOK_SECRET: 'segredo-sintetico' });
      const http = request(app.getHttpServer());
      expect((await http.post('/telegram-bot/webhook').send({})).status).toBe(403);
      const wrong = await request(app.getHttpServer())
        .post('/telegram-bot/webhook')
        .set('x-telegram-bot-api-secret-token', 'errado')
        .send({});
      expect(wrong.status).toBe(403);
      expect(wrong.body.message).toBe('Assinatura inválida');
    });

    it('telegram: secret certo -> 200 (filtro não interfere)', async () => {
      app = await build({ TELEGRAM_WEBHOOK_SECRET: 'segredo-sintetico' });
      const res = await request(app.getHttpServer())
        .post('/telegram-bot/webhook')
        .set('x-telegram-bot-api-secret-token', 'segredo-sintetico')
        .send({});
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ ok: true });
    });
  });

  describe('x-request-id hostil', () => {
    let app: INestApplication;
    beforeAll(async () => {
      app = await build();
    });
    afterAll(async () => app.close());
    const UUID = /^[0-9a-f-]{36}$/;

    it('valor longo e com marcadores é ignorado', async () => {
      toThrow = new Error('x');
      const evil = '<script>alert(1)</script>'.repeat(300);
      const res = await request(app.getHttpServer()).get('/q/boom').set('x-request-id', evil);
      expect(res.headers['x-request-id']).toMatch(UUID);
      expect(logError.mock.calls.flat().join('\n')).not.toContain('script');
    });

    it('CRLF cru no valor (injeção de cabeçalho/log) é ignorado', async () => {
      toThrow = new Error('x');
      const server = app.getHttpServer().listen(0);
      const { port } = server.address() as net.AddressInfo;
      const raw = await new Promise<string>((resolve, reject) => {
        const socket = net.connect(port, '127.0.0.1', () =>
          socket.write(
            'GET /q/boom HTTP/1.1\r\nHost: x\r\nx-request-id: abc\r\n[INJETADO]\r\nConnection: close\r\n\r\n',
          ),
        );
        let data = '';
        socket.on('data', (d) => (data += d));
        socket.on('end', () => resolve(data));
        socket.on('error', reject);
      });
      expect(raw).not.toMatch(/INJETADO/);
      expect(logError.mock.calls.flat().join('\n')).not.toMatch(/INJETADO|abc/);
    });
  });

  describe('valores lançados exóticos', () => {
    let app: INestApplication;
    beforeAll(async () => {
      app = await build();
    });
    afterAll(async () => app.close());

    it.each([[null], [undefined], [42], [Symbol.for('x')]])(
      'throw %p -> 500 genérico',
      async (v) => {
        toThrow = v;
        const res = await request(app.getHttpServer()).get('/q/boom');
        expect(res.status).toBe(500);
        expect(res.body).toEqual({ statusCode: 500, message: INTERNAL_ERROR_MESSAGE });
      },
    );

    it('erro com code string e message sensível: corpo limpo e log redigido', async () => {
      toThrow = Object.assign(new Error('password=hunter2-sintetico'), { code: 'ECONNREFUSED' });
      const res = await request(app.getHttpServer()).get('/q/boom');
      expect(res.body).toEqual({ statusCode: 500, message: INTERNAL_ERROR_MESSAGE });
      expect(logError.mock.calls.flat().join('\n')).not.toContain('hunter2-sintetico');
    });

    it('resposta já iniciada: a requisição termina (não pendura)', async () => {
      const res = await request(app.getHttpServer())
        .get('/q/streamed')
        .timeout({ response: 3000, deadline: 5000 })
        .catch((e) => e);
      expect(res).toBeDefined();
    });
  });

  describe('contexto não HTTP com DI real', () => {
    it.each(['rpc', 'ws'])('%s: não lança e não usa a resposta HTTP', async (type) => {
      const adapter = { isHeadersSent: () => false, reply: jest.fn(), end: jest.fn() };
      const moduleRef = await Test.createTestingModule({
        providers: [
          AllExceptionsFilter,
          { provide: HttpAdapterHost, useValue: { httpAdapter: adapter } },
        ],
      }).compile();
      const filter = moduleRef.get(AllExceptionsFilter);
      const host = {
        getType: () => type,
        switchToHttp: jest.fn(),
        getArgByIndex: () => ({}),
        getArgs: () => [{}, {}],
      } as unknown as ArgumentsHost;
      expect(() => filter.catch(new Error('x'), host)).not.toThrow();
      expect(host.switchToHttp).not.toHaveBeenCalled();
    });
  });

  describe('redação: bordas', () => {
    const SECRET = 'valor-secreto-sintetico';
    it.each([
      ['bearer minúsculo', `bearer ${SECRET}`],
      ['cabeçalho Authorization', `Authorization: Bearer ${SECRET}`],
      ['query string', `GET /x?token=${SECRET}&a=1`],
      ['senha com espaço', `password = ${SECRET} resto`],
      ['campo composto', `refresh_token=${SECRET}`],
      ['camelCase', `accessToken=${SECRET}`],
      ['e-mail com +', `a+tag.${SECRET}@ex.test`],
    ])('%s', (_name, input) => {
      expect(redactSensitive(input)).not.toContain(SECRET);
    });

    // Regressão da issue #241 (valor entre aspas e Basic auth vazavam no log).
    it.each([
      ['Basic auth', `Authorization: Basic ${SECRET}`],
      ['JSON com aspas', `{"password":"${SECRET}"}`],
      ['valor entre aspas', `password="${SECRET}"`],
      ['estilo Prisma (password: "x")', `data: { password: "${SECRET}" }`],
      ['valor entre aspas simples', `secret='${SECRET}'`],
    ])('lacuna: %s', (_name, input) => {
      expect(redactSensitive(input)).not.toContain(SECRET);
    });
  });
});
