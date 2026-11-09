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
import { HttpAdapterHost } from '@nestjs/core';
import { Prisma } from '../../../../generated/prisma/client';
import {
  GlobalExceptionFilter,
  INTERNAL_ERROR_MESSAGE,
  PRISMA_FOREIGN_KEY_MESSAGE,
  PRISMA_NOT_FOUND_MESSAGE,
  PRISMA_UNIQUE_MESSAGE,
  redactSensitive,
} from './global-exception.filter';

// Valores sintéticos que NUNCA podem aparecer no log nem na resposta.
const SECRET_TOKEN = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ1c2VyLTEifQ.c2lnbmF0dXJlLXNlY3JldA';
const SECRET_PASSWORD = 'S3nh@-Sint3tica-9';
const PERSONAL_EMAIL = 'maria.silva@example.com';
// Dado pessoal que `redactSensitive` não reconhece por padrão: só some se o texto nem for logado.
const PERSONAL_NAME = 'Maria Aparecida Sintética';
const PERSONAL_CPF = '000.000.000-00';

function prismaError(code: string, meta?: Record<string, unknown>) {
  return new Prisma.PrismaClientKnownRequestError(
    `Invalid \`prisma.user.create()\` invocation: Unique constraint failed on the fields: (\`email\`) data: { email: "${PERSONAL_EMAIL}", passwordHash: "${SECRET_PASSWORD}" }`,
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

    it('erro de validação do Prisma (carrega os argumentos na mensagem) -> 500 genérico e a mensagem não vai para o log', () => {
      const { run, sent } = setup();
      const error = new Prisma.PrismaClientValidationError(`Argument email: "${PERSONAL_EMAIL}"`, {
        clientVersion: 'test',
      });

      run(error);

      expect(sent().status).toBe(500);
      expect(JSON.stringify(sent().body)).not.toContain(PERSONAL_EMAIL);
      expect(JSON.stringify(errorSpy.mock.calls)).not.toContain(PERSONAL_EMAIL);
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

    it('erro 4xx de biblioteca que se declara exposto (body-parser: JSON inválido) mantém status e mensagem', () => {
      const { run, sent } = setup();

      run(
        Object.assign(new SyntaxError('Unexpected token } in JSON'), {
          statusCode: 400,
          expose: true,
        }),
      );

      expect(sent().status).toBe(400);
      expect(sent().body).toEqual({ statusCode: 400, message: 'Unexpected token } in JSON' });
    });

    it.each<[string, { statusCode: number; expose?: boolean }]>([
      ['401 de SDK de terceiro, sem expose', { statusCode: 401 }],
      ['4xx com expose=false', { statusCode: 400, expose: false }],
      ['5xx sem expose', { statusCode: 502 }],
      ['5xx com expose=true (expose só vale para 4xx)', { statusCode: 502, expose: true }],
    ])(
      'erro com statusCode (%s) -> 500 genérico, sem a mensagem nem o status dele',
      (_label, props) => {
        const { run, sent } = setup();

        run(Object.assign(new Error(`upstream said: token=${SECRET_TOKEN}`), props));

        expect(sent().status).toBe(500);
        expect(sent().body).toEqual({ statusCode: 500, message: INTERNAL_ERROR_MESSAGE });
      },
    );
  });

  describe('log', () => {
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
      const text = loggedText();
      expect(text).not.toContain(PERSONAL_EMAIL);
      expect(text).not.toContain(SECRET_PASSWORD);
    });

    it('erro do Prisma que vira 500: o stack não vai para o log (ele abre com a mensagem que embute os valores enviados)', () => {
      const { run } = setup();
      const error = new Prisma.PrismaClientKnownRequestError(
        `Invalid \`prisma.lead.create()\` invocation: data: { name: "${PERSONAL_NAME}", cpf: "${PERSONAL_CPF}" }`,
        { code: 'P2024', clientVersion: 'test' },
      );

      run(error);

      expect(errorSpy.mock.calls[0]?.[0]).toMatchObject({ prismaCode: 'P2024', statusCode: 500 });
      const text = loggedText();
      expect(text).not.toContain(PERSONAL_NAME);
      expect(text).not.toContain(PERSONAL_CPF);
    });

    it('erro comum que vira 500 continua logando o stack, com a redação aplicada', () => {
      const { run } = setup();

      run(new Error(`falha para ${PERSONAL_EMAIL}`));

      const stack = errorSpy.mock.calls[0]?.[1] as string;
      expect(stack).toContain('    at ');
      expect(stack).not.toContain(PERSONAL_EMAIL);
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
