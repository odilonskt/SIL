import {
  ArgumentsHost,
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  Get,
  HttpException,
  INestApplication,
  Logger,
  NotFoundException,
  Post,
  ServiceUnavailableException,
  UnauthorizedException,
  ValidationPipe,
} from '@nestjs/common';
import { APP_FILTER, BaseExceptionFilter } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { ThrottlerException } from '@nestjs/throttler';
import { IsString } from 'class-validator';
import request from 'supertest';
import { Prisma } from '../../../../generated/prisma/client';
import { AllExceptionsFilter, INTERNAL_ERROR_MESSAGE } from './all-exceptions.filter';

// Todos os valores são sintéticos. O controller lança o que o teste mandar.
let toThrow: unknown;

class BodyDto {
  @IsString()
  name!: string;

  @IsString()
  other!: string;
}

@Controller('t')
class ThrowingController {
  @Get('boom')
  boom() {
    throw toThrow;
  }

  @Post('boom')
  boomPost(@Body() _body: unknown) {
    throw toThrow;
  }

  @Get('items/:token')
  withParam() {
    throw toThrow;
  }

  @Get('handled')
  handled() {
    try {
      throw toThrow;
    } catch {
      return { ok: true }; // o service trata o P2002 e responde com sucesso
    }
  }

  @Post('validated')
  validated(@Body() _body: BodyDto) {
    return { ok: true };
  }
}

function prismaError(
  code: string,
  meta: Record<string, unknown> = { target: ['email-sintetico'] },
) {
  return new Prisma.PrismaClientKnownRequestError(
    'mensagem-do-prisma-sintetica SELECT 1 FROM "User"',
    {
      code,
      clientVersion: 'test',
      meta,
    },
  );
}

async function buildApp(withFilter: boolean): Promise<INestApplication> {
  const moduleRef = await Test.createTestingModule({
    controllers: [ThrowingController],
    providers: withFilter ? [{ provide: APP_FILTER, useClass: AllExceptionsFilter }] : [],
  }).compile();
  const app = moduleRef.createNestApplication();
  // Igual ao main.ts.
  app.useGlobalPipes(
    new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
  );
  await app.init();
  return app;
}

// Mesma leitura de `getApiErrorMessage` (packages/frontend/src/lib/errors.ts), replicada
// porque importar entre pacotes não é permitido.
function readMessage(body: { message?: string | string[] }, fallback: string): string {
  const message = body.message;
  if (Array.isArray(message)) return message[0] ?? fallback;
  if (typeof message === 'string') return message;
  return fallback;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

describe('AllExceptionsFilter', () => {
  let plain: INestApplication;
  let filtered: INestApplication;
  let logError: jest.SpyInstance;

  beforeAll(async () => {
    plain = await buildApp(false);
    filtered = await buildApp(true);
  });
  afterAll(async () => {
    await plain.close();
    await filtered.close();
  });
  beforeEach(() => {
    // Silencia o log do Nest e permite afirmar sobre ele.
    logError = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  });
  afterEach(() => {
    jest.restoreAllMocks();
  });

  const get = (app: INestApplication, path = '/t/boom') => request(app.getHttpServer()).get(path);
  const loggedText = () => logError.mock.calls.flat().join('\n');

  describe('baseline do Nest sem o filtro (confirmado)', () => {
    it('P2002 e Error cru viram 500 { statusCode, message: "Internal server error" }', async () => {
      for (const thrown of [prismaError('P2002'), new Error('x')]) {
        toThrow = thrown;
        const res = await get(plain);
        expect(res.status).toBe(500);
        expect(res.body).toEqual({ statusCode: 500, message: 'Internal server error' });
      }
    });
  });

  describe('HttpException preservada', () => {
    const cases: Array<[string, () => HttpException, number]> = [
      ['400', () => new BadRequestException('msg-400-sintetica'), 400],
      ['401', () => new UnauthorizedException('msg-401-sintetica'), 401],
      ['403', () => new ForbiddenException('msg-403-sintetica'), 403],
      ['404', () => new NotFoundException('Recurso não encontrado'), 404],
      ['409', () => new ConflictException('msg-409-sintetica'), 409],
      ['429', () => new ThrottlerException('msg-429-sintetica'), 429],
    ];

    it.each(cases)('%s mantém status e corpo de getResponse()', async (_name, make, status) => {
      const exception = make();
      toThrow = exception;
      const [withFilter, without] = [await get(filtered), await get(plain)];
      expect(withFilter.status).toBe(status);
      // ThrottlerException tem getResponse() em string; o Nest a embrulha em { statusCode, message }.
      const payload = exception.getResponse();
      expect(withFilter.body).toEqual(
        typeof payload === 'string' ? { statusCode: status, message: payload } : payload,
      );
      expect(withFilter.body).toEqual(without.body);
      expect(logError).not.toHaveBeenCalled();
    });

    it('lista de mensagens do ValidationPipe fica igual à sem filtro', async () => {
      const post = (app: INestApplication) =>
        request(app.getHttpServer()).post('/t/validated').send({ name: 1, extra: 'x' });
      const [withFilter, without] = [await post(filtered), await post(plain)];
      expect(withFilter.status).toBe(400);
      expect(Array.isArray(withFilter.body.message)).toBe(true);
      expect(withFilter.body.message.length).toBeGreaterThan(1);
      expect(withFilter.body).toEqual(without.body);
      expect(readMessage(withFilter.body, 'fallback')).toBe(withFilter.body.message[0]);
    });
  });

  describe('erros conhecidos do Prisma', () => {
    it('P2002 -> 409 sem texto do Prisma', async () => {
      toThrow = prismaError('P2002');
      const res = await get(filtered);
      expect(res.status).toBe(409);
      expect(res.body.statusCode).toBe(409);
      expect(Object.keys(res.body).sort()).toEqual(['error', 'message', 'statusCode']);
      const serialized = JSON.stringify(res.body);
      expect(serialized).not.toMatch(/mensagem-do-prisma|email-sintetico|Prisma|SELECT/);
    });

    it('P2025 -> 404 com a mensagem fixa de owned-write', async () => {
      toThrow = prismaError('P2025');
      const res = await get(filtered);
      expect(res.status).toBe(404);
      expect(res.body.message).toBe('Recurso não encontrado');
      expect(JSON.stringify(res.body)).not.toMatch(
        /mensagem-do-prisma|email-sintetico|Prisma|SELECT/,
      );
    });

    it('P2003 -> 409 com mensagem fixa e sem texto do Prisma', async () => {
      toThrow = prismaError('P2003', { field_name: 'categoryId-sintetico' });
      const res = await get(filtered);
      expect(res.status).toBe(409);
      expect(JSON.stringify(res.body)).not.toMatch(
        /mensagem-do-prisma|categoryId-sintetico|Prisma|SELECT/,
      );
    });

    it.each(['P2014', 'P1001'])('%s continua 500 genérico', async (code) => {
      toThrow = prismaError(code);
      const res = await get(filtered);
      expect(res.status).toBe(500);
      expect(res.body).toEqual({ statusCode: 500, message: INTERNAL_ERROR_MESSAGE });
    });

    it('quando o service trata o P2002, a resposta é a de sucesso e o filtro não age', async () => {
      toThrow = prismaError('P2002');
      const res = await get(filtered, '/t/handled');
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ ok: true });
      expect(logError).not.toHaveBeenCalled();
    });

    it('P2002 é logado uma vez com id e código', async () => {
      toThrow = prismaError('P2002');
      const res = await get(filtered);
      expect(logError).toHaveBeenCalledTimes(1);
      expect(loggedText()).toContain(res.headers['x-request-id']);
      expect(loggedText()).toContain('P2002');
    });
  });

  describe('erro desconhecido', () => {
    it('Error cru com segredo na mensagem -> 500 só com statusCode e message', async () => {
      toThrow = new Error('falha com Bearer eyJ.sintetico.token e SELECT * FROM "User"');
      const res = await get(filtered);
      expect(res.status).toBe(500);
      expect(Object.keys(res.body).sort()).toEqual(['message', 'statusCode']);
      expect(res.body).toEqual({ statusCode: 500, message: INTERNAL_ERROR_MESSAGE });
      expect(res.text).not.toMatch(/Bearer|eyJ|SELECT|at /);
      expect(INTERNAL_ERROR_MESSAGE).not.toBe('Internal server error');
    });

    it('erro estilo axios não vaza response.data nem cabeçalhos', async () => {
      toThrow = Object.assign(new Error('Request failed with status code 502'), {
        isAxiosError: true,
        response: { data: { detalhe: 'corpo-externo-sintetico' } },
        config: { headers: { Authorization: 'Bearer cabecalho-sintetico' } },
      });
      const res = await get(filtered);
      expect(res.status).toBe(500);
      expect(res.body).toEqual({ statusCode: 500, message: INTERNAL_ERROR_MESSAGE });
      expect(res.text).not.toMatch(/corpo-externo-sintetico|cabecalho-sintetico|axios|502/);
      expect(loggedText()).not.toMatch(/corpo-externo-sintetico|cabecalho-sintetico/);
    });

    it.each([
      ['string', 'texto solto'],
      ['objeto', { secret: 'x' }],
    ])('valor lançado que não é Error (%s) -> 500 sem lançar de novo', async (_name, value) => {
      toThrow = value;
      const res = await get(filtered);
      expect(res.status).toBe(500);
      expect(res.body).toEqual({ statusCode: 500, message: INTERNAL_ERROR_MESSAGE });
    });

    it('HttpException 5xx mantém o corpo e é logada', async () => {
      const exception = new ServiceUnavailableException('indisponivel-sintetico');
      toThrow = exception;
      const res = await get(filtered);
      expect(res.status).toBe(503);
      expect(res.body).toEqual(exception.getResponse());
      expect(logError).toHaveBeenCalledTimes(1);
    });
  });

  describe('contexto não HTTP', () => {
    it('delega ao BaseExceptionFilter sem escrever resposta HTTP', () => {
      const base = jest
        .spyOn(BaseExceptionFilter.prototype, 'catch')
        .mockImplementation(() => undefined);
      const switchToHttp = jest.fn();
      const host = { getType: () => 'rpc', switchToHttp } as unknown as ArgumentsHost;
      const error = new Error('x');

      expect(() => new AllExceptionsFilter().catch(error, host)).not.toThrow();
      expect(switchToHttp).not.toHaveBeenCalled();
      expect(base).toHaveBeenCalledWith(error, host);
    });
  });

  describe('id de requisição', () => {
    it('é um UUID do servidor, diferente do x-request-id de entrada, e fora do corpo', async () => {
      toThrow = new Error('x');
      const res = await get(filtered).set('x-request-id', 'valor-do-cliente');
      expect(res.headers['x-request-id']).toMatch(UUID);
      expect(res.headers['x-request-id']).not.toBe('valor-do-cliente');
      expect(JSON.stringify(res.body)).not.toContain(res.headers['x-request-id']);
      expect(Object.keys(res.body)).not.toContain('requestId');
    });
  });

  describe('log do servidor', () => {
    it('traz id, método e rota por template, sem valor de parâmetro nem query', async () => {
      toThrow = new Error('falha-sintetica');
      const res = await get(filtered, '/t/items/segredo-no-caminho?code=abc');
      expect(logError).toHaveBeenCalledTimes(1);
      const text = loggedText();
      expect(text).toContain(res.headers['x-request-id']);
      expect(text).toContain('GET');
      expect(text).toContain('/t/items/:token');
      expect(text).not.toMatch(/segredo-no-caminho|code=abc/);
    });

    it('não registra erro do cliente (4xx)', async () => {
      for (const thrown of [new NotFoundException('x'), new BadRequestException('x')]) {
        toThrow = thrown;
        await get(filtered);
      }
      expect(logError).not.toHaveBeenCalled();
    });

    it('redige JWT, senha e e-mail e não inclui corpo, cabeçalho nem IP', async () => {
      const jwt = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJzaW50ZXRpY28ifQ.assinatura-sintetica';
      toThrow = new Error(
        `falha ${jwt} password=hunter2-sintetico para fulano.sintetico@exemplo.test`,
      );
      const res = await request(filtered.getHttpServer())
        .post('/t/boom')
        .set('Authorization', `Bearer ${jwt}`)
        .send({ campo: 'corpo-sintetico', senha: 'hunter2-sintetico' });

      expect(logError).toHaveBeenCalledTimes(1);
      const text = loggedText();
      expect(text).toContain(res.headers['x-request-id']);
      expect(text).toContain('/t/boom');
      expect(text).not.toMatch(
        /eyJhbGci|hunter2-sintetico|fulano\.sintetico|corpo-sintetico|127\.0\.0\.1|::1/,
      );
    });
  });

  describe('contrato com getApiErrorMessage', () => {
    it('409, 404, 500 e 400 devolvem texto próprio, sem o fallback nem texto do Prisma', async () => {
      const bodies: Array<{ message?: string | string[] }> = [];
      for (const thrown of [prismaError('P2002'), prismaError('P2025'), new Error('x')]) {
        toThrow = thrown;
        bodies.push((await get(filtered)).body);
      }
      bodies.push((await request(filtered.getHttpServer()).post('/t/validated').send({})).body);

      for (const body of bodies) {
        const text = readMessage(body, 'fallback');
        expect(text).not.toBe('fallback');
        expect(text.length).toBeGreaterThan(0);
        expect(text).not.toMatch(/Prisma|SELECT/);
      }
    });
  });
});
