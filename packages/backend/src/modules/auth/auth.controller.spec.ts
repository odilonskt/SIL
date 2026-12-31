import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { Request, Response } from 'express';
import request from 'supertest';
import { applyTrustProxy } from '../../config/trust-proxy';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { TwoFactorService } from './two-factor.service';

function createMockResponse(): jest.Mocked<
  Pick<Response, 'cookie' | 'clearCookie' | 'status' | 'json' | 'redirect'>
> {
  const res = {
    cookie: jest.fn(),
    clearCookie: jest.fn(),
    status: jest.fn(),
    json: jest.fn(),
    redirect: jest.fn(),
  };
  res.status.mockReturnValue(res);
  res.json.mockReturnValue(res);
  return res as unknown as jest.Mocked<
    Pick<Response, 'cookie' | 'clearCookie' | 'status' | 'json' | 'redirect'>
  >;
}

describe('AuthController', () => {
  let controller: AuthController;
  let configGet: jest.Mock;
  let authService: {
    login: jest.Mock;
    register: jest.Mock;
    logout: jest.Mock;
  };

  beforeEach(async () => {
    configGet = jest.fn();
    authService = {
      login: jest.fn(),
      register: jest.fn(),
      logout: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [
        { provide: AuthService, useValue: authService },
        { provide: ConfigService, useValue: { get: configGet } },
        {
          provide: TwoFactorService,
          useValue: { setup: jest.fn(), enable: jest.fn() },
        },
      ],
    }).compile();

    controller = module.get<AuthController>(AuthController);
  });

  it('login seta o cookie access_token como httpOnly e sameSite strict', async () => {
    authService.login.mockResolvedValue({
      user: { id: 'user-1' },
      access_token: 'jwt-token',
    });
    const res = createMockResponse();

    await controller.login(
      { email: 'user@example.com', password: 'senha' },
      res as unknown as Response,
      '127.0.0.1',
      'jest-agent',
    );

    expect(res.cookie).toHaveBeenCalledWith(
      'access_token',
      'jwt-token',
      expect.objectContaining({ httpOnly: true, sameSite: 'strict' }),
    );
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ user: { id: 'user-1' } }));
  });

  it.each([
    [undefined, 7 * 24 * 60 * 60 * 1000],
    ['1h', 60 * 60 * 1000],
  ])('cookie access_token com JWT_EXPIRATION=%s tem maxAge %d', async (expiration, maxAge) => {
    configGet.mockImplementation((key: string) =>
      key === 'JWT_EXPIRATION' ? expiration : undefined,
    );
    authService.login.mockResolvedValue({ user: { id: 'user-1' }, access_token: 'jwt-token' });
    const res = createMockResponse();

    await controller.login(
      { email: 'user@example.com', password: 'senha' },
      res as unknown as Response,
      '127.0.0.1',
      'jest-agent',
    );

    expect(res.cookie).toHaveBeenCalledWith(
      'access_token',
      'jwt-token',
      expect.objectContaining({ maxAge }),
    );
  });

  it.each([
    ['production', true],
    ['development', false],
  ])('cookie secure vem do ConfigService (NODE_ENV=%s)', async (nodeEnv, secure) => {
    authService.login.mockResolvedValue({ user: { id: 'user-1' }, access_token: 'jwt-token' });
    const moduleRef = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [
        { provide: AuthService, useValue: authService },
        {
          provide: ConfigService,
          useValue: { get: (k: string) => (k === 'NODE_ENV' ? nodeEnv : undefined) },
        },
        { provide: TwoFactorService, useValue: { setup: jest.fn(), enable: jest.fn() } },
      ],
    }).compile();
    const res = createMockResponse();

    await moduleRef
      .get(AuthController)
      .login(
        { email: 'user@example.com', password: 'senha' },
        res as unknown as Response,
        '127.0.0.1',
        'jest-agent',
      );

    expect(res.cookie).toHaveBeenCalledWith(
      'access_token',
      'jwt-token',
      expect.objectContaining({ secure }),
    );
  });

  it('login nunca inclui o access_token no corpo da resposta (só no cookie)', async () => {
    authService.login.mockResolvedValue({
      user: { id: 'user-1' },
      access_token: 'jwt-token',
    });
    const res = createMockResponse();

    await controller.login(
      { email: 'user@example.com', password: 'senha' },
      res as unknown as Response,
      '127.0.0.1',
      'jest-agent',
    );

    const [body] = res.json.mock.calls[0] as [Record<string, unknown>];
    expect(body).not.toHaveProperty('access_token');
  });

  it('logout repassa o token do cookie da requisição pro serviço', async () => {
    authService.logout.mockResolvedValue({ message: 'Logout realizado com sucesso' });
    const res = createMockResponse();
    const req = { cookies: { access_token: 'raw-token' } };

    await controller.logout(req as unknown as Request, res as unknown as Response);

    expect(authService.logout).toHaveBeenCalledWith(res, 'raw-token');
  });

  it('login via HTTP com hops=1 repassa o IP de X-Forwarded-For em meta.ip', async () => {
    authService.login.mockResolvedValue({ user: { id: 'user-1' }, access_token: 'jwt-token' });
    const app = (
      await Test.createTestingModule({
        controllers: [AuthController],
        providers: [
          { provide: AuthService, useValue: authService },
          { provide: ConfigService, useValue: { get: jest.fn() } },
          { provide: TwoFactorService, useValue: { setup: jest.fn(), enable: jest.fn() } },
        ],
      }).compile()
    ).createNestApplication<NestExpressApplication>();
    applyTrustProxy(app, 1);
    await app.init();

    await request(app.getHttpServer())
      .post('/auth/login')
      .set('X-Forwarded-For', '203.0.113.7')
      .send({ email: 'user@example.com', password: 'senha' });
    await app.close();

    expect(authService.login).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ ip: '203.0.113.7' }),
    );
  });

  it.each(['enableTwoFactor', 'disableTwoFactor'] as const)(
    '%s tem limite próprio de 5 por minuto',
    (route) => {
      const handler = AuthController.prototype[route];
      expect(Reflect.getMetadata('THROTTLER:LIMITdefault', handler)).toBe(5);
      expect(Reflect.getMetadata('THROTTLER:TTLdefault', handler)).toBe(60000);
    },
  );
});
