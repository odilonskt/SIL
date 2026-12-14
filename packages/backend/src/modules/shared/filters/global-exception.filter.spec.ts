import {
  ArgumentsHost,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { APP_FILTER, HttpAdapterHost } from '@nestjs/core';
import { readFileSync } from 'fs';
import { join } from 'path';
import { Prisma } from '../../../../generated/prisma/client';
import { EgressBlockedError } from '../http/egress-guard';
import {
  EGRESS_BLOCKED_MESSAGE,
  GlobalExceptionFilter,
  globalExceptionFilterProviders,
  INTERNAL_ERROR_MESSAGE,
  INVALID_JSON_MESSAGE,
  PRISMA_FOREIGN_KEY_DELETE_MESSAGE,
  PRISMA_FOREIGN_KEY_MESSAGE,
  PRISMA_FOREIGN_KEY_NEUTRAL_MESSAGE,
  PRISMA_NOT_FOUND_MESSAGE,
  PRISMA_UNIQUE_MESSAGE,
  redactSensitive,
} from './global-exception.filter';

// Valores sintéticos que NUNCA podem aparecer no log nem na resposta.
const SECRET_TOKEN = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ1c2VyLTEifQ.c2lnbmF0dXJlLXNlY3JldA';
const SECRET_PASSWORD = 'S3nh@-Sint3tica-9';
const PERSONAL_EMAIL = 'maria.silva@example.com';

function prismaError(code: string, meta?: Record<string, unknown>, invocation = 'user.create') {
  return new Prisma.PrismaClientKnownRequestError(
    `Invalid \`prisma.${invocation}()\` invocation: Unique constraint failed on the fields: (\`email\`) data: { email: "${PERSONAL_EMAIL}", passwordHash: "${SECRET_PASSWORD}" }`,
    { code, clientVersion: 'test', meta },
  );
}

function setup(requestOverrides: Record<string, unknown> = {}) {
  const adapter = {
    reply: jest.fn(),
    setHeader: jest.fn(),
    isHeadersSent: jest.fn().mockReturnValue(false),
  };
  const filter = new GlobalExceptionFilter({ httpAdapter: adapter } as unknown as HttpAdapterHost);

  const request = {
    method: 'POST',
    url: `/api/v1/auth/login?token=${SECRET_TOKEN}`,
    baseUrl: '',
    route: { path: '/api/v1/auth/login' },
    headers: { authorization: `Bearer ${SECRET_TOKEN}`, cookie: `session=${SECRET_TOKEN}` },
    body: { email: PERSONAL_EMAIL, password: SECRET_PASSWORD },
    ...requestOverrides,
  };
  const response = {};
  const host = {
    switchToHttp: () => ({ getRequest: () => request, getResponse: () => response }),
  } as unknown as ArgumentsHost;

  const run = (error: unknown) => filter.catch(error, host);
  const sent = () => {
    const [res, body, status] = adapter.reply.mock.calls[0] as [unknown, unknown, number];
    return { res, body, status };
  };
  return { adapter, response, run, sent };
}

describe('GlobalExceptionFilter', () => {
  let errorSpy: jest.SpyInstance;
  let warnSpy: jest.SpyInstance;

  beforeEach(() => {
    errorSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation();
    warnSpy = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
  });

  afterEach(() => jest.restoreAllMocks());

  describe('erros do Prisma', () => {
    it.each([
      ['P2002', 409, PRISMA_UNIQUE_MESSAGE],
      ['P2003', 400, PRISMA_FOREIGN_KEY_MESSAGE],
      ['P2025', 404, PRISMA_NOT_FOUND_MESSAGE],
    ])('%s -> %i com mensagem fixa, sem texto do Prisma', (code, status, message) => {
      const { run, sent } = setup();

      run(prismaError(code, { target: ['email'], modelName: 'User' }));

      const out = sent();
      expect(out.status).toBe(status);
      expect(out.body).toMatchObject({ statusCode: status, message });
      const json = JSON.stringify(out.body);
      expect(json).not.toMatch(/prisma|invocation|email|User|passwordHash|constraint/i);
      expect(json).not.toContain(PERSONAL_EMAIL);
      expect(json).not.toContain(SECRET_PASSWORD);
    });

    it('código Prisma desconhecido (ex.: P2034) -> 500 genérico', () => {
      const { run, sent } = setup();

      run(prismaError('P2034'));

      expect(sent().status).toBe(500);
      expect(sent().body).toEqual({ statusCode: 500, message: INTERNAL_ERROR_MESSAGE });
    });

    it('erro de validação do Prisma (carrega os argumentos na mensagem) -> 500 genérico e nada da mensagem/stack vai para o log', () => {
      const { run, sent } = setup();
      const error = new Prisma.PrismaClientValidationError(
        `Invalid \`prisma.user.create()\` invocation: Argument email: "${PERSONAL_EMAIL}" cpf 123.456.789-00 nome Joao da Silva`,
        { clientVersion: 'test' },
      );

      run(error);

      expect(sent().status).toBe(500);
      expect(JSON.stringify(sent().body)).not.toContain(PERSONAL_EMAIL);
      expect(errorSpy).toHaveBeenCalledTimes(1);
      // TODOS os argumentos do logger (entrada e stack), não só o primeiro.
      const everything = JSON.stringify(errorSpy.mock.calls);
      for (const personal of [PERSONAL_EMAIL, '[email]', '123.456.789-00', 'Joao da Silva']) {
        expect(everything).not.toContain(personal);
      }
      expect(errorSpy.mock.calls[0]?.[0]).toMatchObject({ error: 'PrismaClientValidationError' });
      expect(errorSpy.mock.calls[0]?.[1]).toBeUndefined();
    });

    it('P2003 de remoção (prisma.product.delete) -> 409 com mensagem de dependentes', () => {
      const { run, sent } = setup();

      run(prismaError('P2003', { modelName: 'Product' }, 'product.delete'));

      expect(sent().status).toBe(409);
      expect(sent().body).toMatchObject({
        statusCode: 409,
        message: PRISMA_FOREIGN_KEY_DELETE_MESSAGE,
      });
    });

    it('P2003 de remoção também é reconhecido com a mensagem colorida (ANSI) do Prisma', () => {
      const { run, sent } = setup();
      const error = new Prisma.PrismaClientKnownRequestError(
        '\u001b[31mInvalid \u001b[1m`prisma.product.deleteMany()`\u001b[22m invocation:\u001b[39m',
        { code: 'P2003', clientVersion: 'test' },
      );

      run(error);

      expect(sent().status).toBe(409);
    });

    it('P2003 sem como distinguir a operação -> 400 com mensagem neutra (limitação: meta do Prisma não traz a operação)', () => {
      const { run, sent } = setup();
      const error = new Prisma.PrismaClientKnownRequestError('Foreign key constraint violated', {
        code: 'P2003',
        clientVersion: 'test',
        meta: { driverAdapterError: { cause: { kind: 'ForeignKeyConstraintViolation' } } },
      });

      run(error);

      expect(sent().status).toBe(400);
      expect(sent().body).toMatchObject({ message: PRISMA_FOREIGN_KEY_NEUTRAL_MESSAGE });
    });
  });

  describe('HttpException de domínio é preservada', () => {
    it.each([
      [new BadRequestException('Dados inválidos'), 400],
      [new UnauthorizedException('Sessão expirada'), 401],
      [new ForbiddenException('Apenas administradores podem criar produtos'), 403],
      [new NotFoundException('Categoria não encontrada'), 404],
      [new ConflictException('Categoria já existe'), 409],
      [new HttpException('Too Many Requests', 429), 429],
    ])('%# mantém status %i e o mesmo corpo de antes', (exception, status) => {
      const { run, sent } = setup();

      run(exception);

      expect(sent().status).toBe(status);
      const expected = exception.getResponse();
      expect(sent().body).toEqual(
        typeof expected === 'string' ? { statusCode: status, message: expected } : expected,
      );
    });

    it('corpo objeto (ex.: lista de mensagens do ValidationPipe) passa intacto', () => {
      const { run, sent } = setup();
      const body = { statusCode: 400, message: ['name should not be empty'], error: 'Bad Request' };

      run(new BadRequestException(body));

      expect(sent().body).toEqual(body);
    });

    it('4xx de domínio não gera log (fluxo normal da API)', () => {
      const { run } = setup();

      run(new NotFoundException('Produto não encontrado'));

      expect(errorSpy).not.toHaveBeenCalled();
      expect(warnSpy).not.toHaveBeenCalled();
    });
  });

  describe('EgressBlockedError (SSRF, #808)', () => {
    it('responde 400 genérico em pt-BR, sem host, IP nem motivo; o motivo vai só para o log', () => {
      const { run, sent } = setup();

      run(new EgressBlockedError('endereço privado ou reservado'));

      expect(sent().status).toBe(400);
      expect(sent().body).toEqual({ statusCode: 400, message: EGRESS_BLOCKED_MESSAGE });
      expect(EGRESS_BLOCKED_MESSAGE).toBe('Endereço de destino não permitido');
      expect(JSON.stringify(sent().body)).not.toMatch(/privado|reservado|10\.|127\./);
      expect(warnSpy.mock.calls[0]?.[0]).toMatchObject({
        statusCode: 400,
        error: 'EgressBlockedError',
        message: expect.stringContaining('endereço privado ou reservado'),
      });
    });
  });

  describe('erro desconhecido', () => {
    it('Error comum -> 500 genérico, sem stack, SQL, token nem a mensagem original', () => {
      const { run, sent } = setup();

      run(
        new Error(`connect ECONNREFUSED 10.0.0.5:5432 SELECT * FROM "User" token=${SECRET_TOKEN}`),
      );

      expect(sent().status).toBe(500);
      expect(sent().body).toEqual({ statusCode: 500, message: INTERNAL_ERROR_MESSAGE });
    });

    it('valor lançado que não é Error (string, undefined) -> 500 genérico', () => {
      const first = setup();
      first.run('boom');
      expect(first.sent().body).toEqual({ statusCode: 500, message: INTERNAL_ERROR_MESSAGE });

      const second = setup();
      second.run(undefined);
      expect(second.sent().status).toBe(500);
    });

    it('erro HTTP de biblioteca (body-parser: JSON inválido) mantém o status 4xx de hoje', () => {
      const { run, sent } = setup();

      run(
        Object.assign(new SyntaxError('Unexpected token } in JSON'), {
          statusCode: 400,
          expose: true,
        }),
      );

      expect(sent().status).toBe(400);
      expect(sent().body).toMatchObject({ statusCode: 400 });
    });

    it('JSON malformado (body-parser) -> 400 com mensagem em português, sem repetir o corpo enviado', () => {
      const { run, sent } = setup();

      run(
        Object.assign(
          new SyntaxError('Bad control character in string literal in JSON at position 12: "senha'),
          {
            statusCode: 400,
            status: 400,
            expose: true,
            type: 'entity.parse.failed',
          },
        ),
      );

      expect(sent().status).toBe(400);
      expect(sent().body).toEqual({ statusCode: 400, message: INVALID_JSON_MESSAGE });
      expect(JSON.stringify(sent().body)).not.toContain('senha');
    });

    it('erro nosso com type entity.parse.failed (não SyntaxError) mantém o texto próprio', () => {
      const { run, sent } = setup();

      run(
        Object.assign(new Error('Documento aninhado demais'), {
          statusCode: 400,
          expose: true,
          type: 'entity.parse.failed',
        }),
      );

      expect(sent().body).toEqual({ statusCode: 400, message: 'Documento aninhado demais' });
    });

    it('erro 4xx de biblioteca SEM expose (ex.: Stripe 401/429) -> 500 genérico, sem status nem texto da API externa', () => {
      for (const statusCode of [401, 403, 429]) {
        const { run, sent } = setup();

        run(
          Object.assign(new Error(`Invalid API Key provided: sk_live_***${SECRET_PASSWORD}`), {
            statusCode,
          }),
        );

        expect(sent().status).toBe(500);
        expect(sent().body).toEqual({ statusCode: 500, message: INTERNAL_ERROR_MESSAGE });
      }
    });

    it('erro 4xx de biblioteca com expose false -> 500 genérico', () => {
      const { run, sent } = setup();

      run(Object.assign(new Error('segredo'), { statusCode: 400, expose: false }));

      expect(sent().status).toBe(500);
      expect(JSON.stringify(sent().body)).not.toContain('segredo');
    });

    it('erro público de biblioteca (expose: true, ex.: payload too large) continua repassando o 4xx', () => {
      const { run, sent } = setup();

      run(Object.assign(new Error('request entity too large'), { statusCode: 413, expose: true }));

      expect(sent().status).toBe(413);
      expect(sent().body).toEqual({ statusCode: 413, message: 'request entity too large' });
    });

    it('erro HTTP 5xx de biblioteca não vaza a mensagem original', () => {
      const { run, sent } = setup();

      run(
        Object.assign(new Error(`upstream said: token=${SECRET_TOKEN}`), {
          statusCode: 502,
          expose: true,
        }),
      );

      expect(sent().status).toBe(502);
      expect(JSON.stringify(sent().body)).not.toContain(SECRET_TOKEN);
    });
  });

  describe('log', () => {
    // Todos os argumentos de error/warn (entrada do log e stack).
    function loggedText(): string {
      return JSON.stringify([...errorSpy.mock.calls, ...warnSpy.mock.calls]);
    }

    it('inclui o id da requisição (x-request-id) e o detalhe do erro, e devolve o id no header', () => {
      const { run, adapter, response } = setup({
        headers: { 'x-request-id': 'req-abc-123', authorization: `Bearer ${SECRET_TOKEN}` },
      });

      run(new Error('falha ao chamar a API externa'));

      const entry = errorSpy.mock.calls[0]?.[0] as Record<string, unknown>;
      expect(entry).toMatchObject({
        requestId: 'req-abc-123',
        method: 'POST',
        route: '/api/v1/auth/login',
        statusCode: 500,
        error: 'Error',
        message: 'falha ao chamar a API externa',
      });
      expect(adapter.setHeader).toHaveBeenCalledWith(response, 'x-request-id', 'req-abc-123');
    });

    it('gera um id quando o cliente não manda, e descarta um x-request-id suspeito (injeção de log)', () => {
      const generated = setup({ headers: {} });
      generated.run(new Error('x'));
      expect((errorSpy.mock.calls[0]?.[0] as { requestId: string }).requestId).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
      );

      errorSpy.mockClear();
      const forged = setup({ headers: { 'x-request-id': 'ok\nFORGED LOG LINE' } });
      forged.run(new Error('x'));
      expect((errorSpy.mock.calls[0]?.[0] as { requestId: string }).requestId).not.toContain(
        'FORGED',
      );
    });

    it('não registra Authorization, cookie, query string, corpo, senha, token nem e-mail (erro desconhecido)', () => {
      const { run } = setup();

      run(
        new Error(
          `falha para ${PERSONAL_EMAIL}: password=${SECRET_PASSWORD} Authorization: Bearer ${SECRET_TOKEN} token=${SECRET_TOKEN}`,
        ),
      );

      const text = loggedText();
      expect(errorSpy).toHaveBeenCalled();
      expect(text).not.toContain(SECRET_TOKEN);
      expect(text).not.toContain(SECRET_PASSWORD);
      expect(text).not.toContain(PERSONAL_EMAIL);
      expect(text).not.toMatch(/Bearer eyJ/);
    });

    it('erro do Prisma: loga o código e a meta estrutural, mas não a mensagem (que embute os valores enviados)', () => {
      const { run } = setup();

      run(prismaError('P2002', { target: ['email'] }));

      const entry = warnSpy.mock.calls[0]?.[0] as Record<string, unknown>;
      expect(entry).toMatchObject({
        prismaCode: 'P2002',
        prismaMeta: { target: ['email'] },
        statusCode: 409,
      });
      expect(entry.message).toBeUndefined();
      const text = loggedText();
      expect(text).not.toContain(PERSONAL_EMAIL);
      expect(text).not.toContain(SECRET_PASSWORD);
    });

    it('erro do Prisma: meta só com nomes estruturais (valores e chaves desconhecidas não vão para o log)', () => {
      const { run } = setup();

      run(
        prismaError('P2025', {
          modelName: 'User',
          cause: `Record ${PERSONAL_EMAIL} not found`,
          target: ['email'],
          driverAdapterError: { value: PERSONAL_EMAIL },
        }),
      );

      expect(warnSpy.mock.calls[0]?.[0]).toMatchObject({
        prismaMeta: { modelName: 'User', target: ['email'] },
      });
      expect(loggedText()).not.toContain(PERSONAL_EMAIL);
    });

    it('erro 5xx do Prisma com código não mapeado: loga classe e código, sem mensagem nem stack', () => {
      const { run } = setup();

      run(prismaError('P2034'));

      expect(errorSpy.mock.calls[0]?.[0]).toMatchObject({
        error: 'PrismaClientKnownRequestError',
        prismaCode: 'P2034',
      });
      expect(errorSpy.mock.calls[0]?.[1]).toBeUndefined();
      const text = loggedText();
      expect(text).not.toContain(PERSONAL_EMAIL);
      expect(text).not.toContain(SECRET_PASSWORD);
      expect(text).not.toContain('[email]');
    });

    it('erro comum 5xx mantém o stack no log, redigido', () => {
      const { run } = setup();

      run(new Error(`falha para ${PERSONAL_EMAIL}`));

      const stack = errorSpy.mock.calls[0]?.[1] as string;
      expect(stack).toContain('falha para [email]');
      expect(loggedText()).not.toContain(PERSONAL_EMAIL);
    });

    it('a rota logada é o padrão da rota, não a URL com query string', () => {
      const { run } = setup({ route: undefined, url: `/api/v1/x?token=${SECRET_TOKEN}` });

      run(new Error('x'));

      expect(loggedText()).not.toContain(SECRET_TOKEN);
      expect((errorSpy.mock.calls[0]?.[0] as { route: string }).route).toBe('/api/v1/x');
    });
  });

  it('não responde duas vezes quando os headers já foram enviados', () => {
    const { run, adapter } = setup();
    adapter.isHeadersSent.mockReturnValue(true);

    run(new Error('x'));

    expect(adapter.reply).not.toHaveBeenCalled();
  });
});

describe('redactSensitive', () => {
  it.each([
    [`user ${PERSONAL_EMAIL} falhou`, PERSONAL_EMAIL],
    [`jwt ${SECRET_TOKEN}`, SECRET_TOKEN],
    [`Authorization: Bearer abc.def-123`, 'abc.def-123'],
    [`{"password":"${SECRET_PASSWORD}"}`, SECRET_PASSWORD],
    [`senha=${SECRET_PASSWORD}`, SECRET_PASSWORD],
    [`apiKey: 0123456789abcdef0123456789abcdef0123`, '0123456789abcdef0123456789abcdef0123'],
  ])('remove o valor sensível de %j', (text, secret) => {
    expect(redactSensitive(text)).not.toContain(secret);
  });

  it('mantém o texto comum', () => {
    expect(redactSensitive('connect ECONNREFUSED 10.0.0.5:5432')).toBe(
      'connect ECONNREFUSED 10.0.0.5:5432',
    );
  });
});

describe('registro do filtro global', () => {
  it('globalExceptionFilterProviders contém o provider APP_FILTER com GlobalExceptionFilter', () => {
    expect(globalExceptionFilterProviders).toContainEqual({
      provide: APP_FILTER,
      useClass: GlobalExceptionFilter,
    });
  });

  it('app.module.ts espalha globalExceptionFilterProviders nos providers do AppModule', () => {
    const source = readFileSync(join(__dirname, '../../../app.module.ts'), 'utf8');

    expect(source).toMatch(/import\s*{[^}]*globalExceptionFilterProviders[^}]*}\s*from/);
    expect(source).toMatch(/providers:\s*\[[^\]]*\.\.\.globalExceptionFilterProviders/s);
  });
});
