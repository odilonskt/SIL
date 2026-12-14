import { UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import type { Request, Response } from 'express';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { TwoFactorService } from './two-factor.service';
import { openToken, sealToken } from './utils/cookie-token-crypto';

// fix-oauth-account-takeover: o callback OAuth é um redirect de navegador —
// não pode devolver JSON nem pôr token na URL (vazaria em histórico/log).
// O pendingToken do 2FA vai em cookie httpOnly; a recusa do serviço vira um
// redirect genérico, não um 401 cru (design.md Decisão 4 e proposal.md).

function createMockResponse(): jest.Mocked<
  Pick<Response, 'cookie' | 'clearCookie' | 'json' | 'redirect'>
> {
  const res = { cookie: jest.fn(), clearCookie: jest.fn(), json: jest.fn(), redirect: jest.fn() };
  res.json.mockReturnValue(res);
  return res as unknown as jest.Mocked<
    Pick<Response, 'cookie' | 'clearCookie' | 'json' | 'redirect'>
  >;
}

describe('AuthController — callback OAuth e 2FA do login social', () => {
  let controller: AuthController;
  let authService: {
    oauthLogin: jest.Mock;
    completeTwoFactorLogin: jest.Mock;
    confirmOAuthLink: jest.Mock;
  };

  beforeEach(async () => {
    authService = {
      oauthLogin: jest.fn(),
      completeTwoFactorLogin: jest.fn(),
      confirmOAuthLink: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [
        { provide: AuthService, useValue: authService },
        {
          provide: ConfigService,
          useValue: {
            get: jest.fn((k: string) =>
              k === 'JWT_COOKIE_ENCRYPTION_KEY' ? undefined : 'http://localhost:3000',
            ),
          },
        },
        { provide: TwoFactorService, useValue: { setup: jest.fn(), enable: jest.fn() } },
      ],
    }).compile();

    controller = module.get<AuthController>(AuthController);
  });

  describe('callback (googleAuthCallback)', () => {
    it('conta com 2FA: redireciona para ?requires2fa=1, sem access_token, com o pendingToken só no cookie', async () => {
      authService.oauthLogin.mockResolvedValue({ requires2FA: true, pendingToken: 'pending.jwt' });
      const req = {
        user: { provider: 'GOOGLE' },
        ip: '127.0.0.1',
        headers: {},
      } as unknown as Request;
      const res = createMockResponse();

      await controller.googleAuthCallback(req, res as unknown as Response);

      expect(res.redirect).toHaveBeenCalledWith('http://localhost:3000/login?requires2fa=1');
      const redirectUrl = res.redirect.mock.calls[0][0] as string;
      expect(redirectUrl).not.toContain('pending.jwt');

      const accessTokenCookieCall = res.cookie.mock.calls.find(([name]) => name === 'access_token');
      expect(accessTokenCookieCall).toBeUndefined();

      const pendingCookieCall = res.cookie.mock.calls.find(
        ([, value]) => value === 'pending.jwt',
      ) as unknown as [string, string, Record<string, unknown>] | undefined;
      expect(pendingCookieCall).toBeDefined();
      expect(pendingCookieCall?.[2]).toEqual(expect.objectContaining({ httpOnly: true }));
    });

    it('vínculo recusado pelo serviço: redireciona para ?error=oauth_unavailable em vez de deixar o 401 vazar como JSON', async () => {
      authService.oauthLogin.mockRejectedValue(new UnauthorizedException('Credenciais inválidas'));
      const req = {
        user: { provider: 'GOOGLE' },
        ip: '127.0.0.1',
        headers: {},
      } as unknown as Request;
      const res = createMockResponse();

      await controller.googleAuthCallback(req, res as unknown as Response);

      expect(res.redirect).toHaveBeenCalledWith(
        'http://localhost:3000/login?error=oauth_unavailable',
      );
      expect(res.json).not.toHaveBeenCalled();
    });

    it('login concluído: ainda redireciona para o dashboard com o access_token só no cookie', async () => {
      authService.oauthLogin.mockResolvedValue({
        user: { id: 'user-1' },
        access_token: 'jwt-token',
      });
      const req = {
        user: { provider: 'GOOGLE' },
        ip: '127.0.0.1',
        headers: {},
      } as unknown as Request;
      const res = createMockResponse();

      await controller.googleAuthCallback(req, res as unknown as Response);

      expect(res.redirect).toHaveBeenCalledWith('http://localhost:3000/dashboard');
      expect(res.cookie).toHaveBeenCalledWith(
        'access_token',
        'jwt-token',
        expect.objectContaining({ httpOnly: true }),
      );
    });
  });

  describe('vínculo por e-mail', () => {
    it('callback com requiresLinkConfirmation: redireciona para ?link=1, sem cookie de sessão', async () => {
      authService.oauthLogin.mockResolvedValue({ requiresLinkConfirmation: true });
      const req = {
        user: { provider: 'GOOGLE' },
        ip: '127.0.0.1',
        headers: {},
      } as unknown as Request;
      const res = createMockResponse();

      await controller.googleAuthCallback(req, res as unknown as Response);

      expect(res.redirect).toHaveBeenCalledWith('http://localhost:3000/login?link=1');
      expect(res.cookie).not.toHaveBeenCalled();
    });

    it('confirm-link com 2FA: pendingToken só no cookie httpOnly, nunca no corpo', async () => {
      authService.confirmOAuthLink.mockResolvedValue({
        requires2FA: true,
        pendingToken: 'pending.jwt',
      });
      const res = createMockResponse();

      await controller.confirmOAuthLink(
        { token: 't' },
        res as unknown as Response,
        '127.0.0.1',
        'ua',
      );

      expect(res.json).toHaveBeenCalledWith({ requires2FA: true });
      expect(res.cookie).toHaveBeenCalledWith(
        'oauth_2fa_pending',
        'pending.jwt',
        expect.objectContaining({ httpOnly: true }),
      );
    });

    it('confirm-link sem 2FA: define o cookie de sessão', async () => {
      authService.confirmOAuthLink.mockResolvedValue({
        user: { id: 'u' },
        access_token: 'jwt-token',
      });
      const res = createMockResponse();

      await controller.confirmOAuthLink(
        { token: 't' },
        res as unknown as Response,
        '127.0.0.1',
        'ua',
      );

      expect(res.cookie).toHaveBeenCalledWith(
        'access_token',
        'jwt-token',
        expect.objectContaining({ httpOnly: true }),
      );
    });
  });

  describe('2fa/login', () => {
    it('usa o pendingToken do cookie quando o corpo da requisição não traz nenhum', async () => {
      authService.completeTwoFactorLogin.mockResolvedValue({
        user: { id: 'user-1' },
        access_token: 'jwt-token',
      });
      const res = createMockResponse();
      const req = { cookies: { oauth_2fa_pending: 'pending-from-cookie' } } as unknown as Request;

      await controller.verifyTwoFactorLogin(
        { code: '123456' } as never,
        res as unknown as Response,
        '127.0.0.1',
        'jest-agent',
        req,
      );

      expect(authService.completeTwoFactorLogin).toHaveBeenCalledWith(
        'pending-from-cookie',
        '123456',
        expect.anything(),
      );
      expect(res.clearCookie).toHaveBeenCalledWith('oauth_2fa_pending', expect.anything());
    });
  });
});

// Alertas #16 e #21 (clear-text-storage): com a chave configurada (obrigatória em produção), o
// valor de nenhum cookie de sessão/2FA é o JWT legível.
describe('AuthController — cookies de sessão e 2FA selados (produção)', () => {
  const KEY = 'synthetic-cookie-key-0123456789abcdef';
  const PENDING_JWT = 'eyJhbGciOiJIUzI1NiJ9.pending.sig';
  const ACCESS_JWT = 'eyJhbGciOiJIUzI1NiJ9.access.sig';
  let controller: AuthController;
  let authService: { oauthLogin: jest.Mock; completeTwoFactorLogin: jest.Mock };

  beforeEach(async () => {
    authService = { oauthLogin: jest.fn(), completeTwoFactorLogin: jest.fn() };
    const config: Record<string, string> = {
      JWT_COOKIE_ENCRYPTION_KEY: KEY,
      NODE_ENV: 'production',
      FRONTEND_URL: 'https://app.exemplo.com',
      JWT_EXPIRATION: '7d',
    };
    const module: TestingModule = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [
        { provide: AuthService, useValue: authService },
        { provide: ConfigService, useValue: { get: jest.fn((k: string) => config[k]) } },
        { provide: TwoFactorService, useValue: { setup: jest.fn(), enable: jest.fn() } },
      ],
    }).compile();
    controller = module.get<AuthController>(AuthController);
  });

  const oauthReq = {
    user: { provider: 'GOOGLE' },
    ip: '127.0.0.1',
    headers: {},
  } as unknown as Request;

  it('cookie do 2FA pendente: valor selado (não é o JWT), httpOnly, secure, strict, path e maxAge curtos', async () => {
    authService.oauthLogin.mockResolvedValue({ requires2FA: true, pendingToken: PENDING_JWT });
    const res = createMockResponse();

    await controller.googleAuthCallback(oauthReq, res as unknown as Response);

    const [name, value, options] = res.cookie.mock.calls[0] as unknown as [
      string,
      string,
      Record<string, unknown>,
    ];
    expect(name).toBe('oauth_2fa_pending');
    expect(value).not.toContain(PENDING_JWT);
    expect(openToken(value, KEY)).toBe(PENDING_JWT);
    expect(options).toEqual(
      expect.objectContaining({
        httpOnly: true,
        secure: true,
        sameSite: 'strict',
        path: '/api/v1/auth/2fa/login',
        maxAge: 5 * 60 * 1000,
      }),
    );
  });

  it('cookie access_token do login social: valor selado, httpOnly, secure, strict', async () => {
    authService.oauthLogin.mockResolvedValue({ user: { id: 'u1' }, access_token: ACCESS_JWT });
    const res = createMockResponse();

    await controller.googleAuthCallback(oauthReq, res as unknown as Response);

    const [name, value, options] = res.cookie.mock.calls[0] as unknown as [
      string,
      string,
      Record<string, unknown>,
    ];
    expect(name).toBe('access_token');
    expect(value).not.toContain(ACCESS_JWT);
    expect(openToken(value, KEY)).toBe(ACCESS_JWT);
    expect(options).toEqual(
      expect.objectContaining({ httpOnly: true, secure: true, sameSite: 'strict' }),
    );
  });

  describe('2fa/login', () => {
    const call = (cookie: string) => {
      authService.completeTwoFactorLogin.mockResolvedValue({
        user: { id: 'u1' },
        access_token: ACCESS_JWT,
      });
      const req = { cookies: { oauth_2fa_pending: cookie } } as unknown as Request;
      return controller.verifyTwoFactorLogin(
        { code: '123456' } as never,
        createMockResponse() as unknown as Response,
        '127.0.0.1',
        'jest-agent',
        req,
      );
    };

    it('abre o cookie selado antes de verificar o JWT', async () => {
      await call(sealToken(PENDING_JWT, KEY));

      expect(authService.completeTwoFactorLogin).toHaveBeenCalledWith(
        PENDING_JWT,
        '123456',
        expect.anything(),
      );
    });

    it('recusa o cookie em texto (não selado): o token chega vazio ao serviço', async () => {
      await call(PENDING_JWT);

      expect(authService.completeTwoFactorLogin).toHaveBeenCalledWith(
        '',
        '123456',
        expect.anything(),
      );
    });
  });
});
