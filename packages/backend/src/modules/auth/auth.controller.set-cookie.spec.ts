import { ExecutionContext, INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { GoogleAuthGuard } from './guards/google-auth.guard';
import { TwoFactorService } from './two-factor.service';
import { openToken } from './utils/cookie-token-crypto';

// Lê o `Set-Cookie` real da resposta HTTP (#809): atributos e valor não legível.
const KEY = 'synthetic-cookie-key-0123456789abcdef';
const JWT = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ1MSJ9.assinatura'; // formato de JWT, valor sintético
const PENDING = 'eyJhbGciOiJIUzI1NiJ9.eyJwdXJwb3NlIjoiMmZhLXBlbmRpbmcifQ.assinatura';

describe('AuthController: Set-Cookie de login e OAuth (#809)', () => {
  let app: INestApplication;
  let authService: { login: jest.Mock; oauthLogin: jest.Mock; completeTwoFactorLogin: jest.Mock };

  async function boot(nodeEnv: string) {
    authService = { login: jest.fn(), oauthLogin: jest.fn(), completeTwoFactorLogin: jest.fn() };
    const moduleRef = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [
        { provide: AuthService, useValue: authService },
        { provide: TwoFactorService, useValue: {} },
        {
          provide: ConfigService,
          useValue: {
            get: (k: string) =>
              ({
                NODE_ENV: nodeEnv,
                JWT_COOKIE_ENCRYPTION_KEY: KEY,
                JWT_EXPIRATION: '7d',
                FRONTEND_URL: 'http://localhost:3000',
              })[k],
          },
        },
      ],
    })
      .overrideGuard(GoogleAuthGuard)
      .useValue({
        canActivate: (ctx: ExecutionContext) => {
          ctx.switchToHttp().getRequest().user = { provider: 'GOOGLE' };
          return true;
        },
      })
      .compile();
    app = moduleRef.createNestApplication();
    app.use(cookieParser());
    await app.init();
  }

  afterEach(() => app.close());

  const cookieOf = (res: request.Response, name: string): string =>
    (res.headers['set-cookie'] as unknown as string[]).find((c) => c.startsWith(`${name}=`)) ?? '';

  it('login em production: access_token HttpOnly, SameSite=Strict, Secure e valor lacrado', async () => {
    await boot('production');
    authService.login.mockResolvedValue({ user: { id: 'u1' }, access_token: JWT });

    const res = await request(app.getHttpServer()).post('/auth/login').send({});
    const cookie = cookieOf(res, 'access_token');

    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Strict/i);
    expect(cookie).toMatch(/Secure/i);
    expect(cookie).not.toContain(JWT.split('.')[0]!);
    expect(cookie).toMatch(/^access_token=e1\./);
    expect(openToken(decodeURIComponent(cookie.split(';')[0]!.split('=')[1]!), KEY)).toBe(JWT);
  });

  it('login em development: sem Secure (http local), mas HttpOnly e Strict', async () => {
    await boot('development');
    authService.login.mockResolvedValue({ user: { id: 'u1' }, access_token: JWT });

    const cookie = cookieOf(
      await request(app.getHttpServer()).post('/auth/login').send({}),
      'access_token',
    );

    expect(cookie).not.toMatch(/Secure/i);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Strict/i);
  });

  it('OAuth com 2FA em production: oauth_2fa_pending lacrado, HttpOnly, Strict, Secure, path restrito, 5 min', async () => {
    await boot('production');
    authService.oauthLogin.mockResolvedValue({ requires2FA: true, pendingToken: PENDING });

    const res = await request(app.getHttpServer()).get('/auth/google/callback');
    const cookie = cookieOf(res, 'oauth_2fa_pending');

    expect(res.status).toBe(302);
    expect(res.headers.location).toBe('http://localhost:3000/login?requires2fa=1');
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Strict/i);
    expect(cookie).toMatch(/Secure/i);
    expect(cookie).toMatch(/Path=\/api\/v1\/auth\/2fa\/login/);
    expect(cookie).toMatch(/Max-Age=300/);
    expect(cookie).not.toContain(PENDING.split('.')[0]!);
    expect(cookie).toMatch(/^oauth_2fa_pending=e1\./);
  });

  it('OAuth sem 2FA em production: access_token lacrado, HttpOnly, Strict, Secure', async () => {
    await boot('production');
    authService.oauthLogin.mockResolvedValue({ user: { id: 'u1' }, access_token: JWT });

    const cookie = cookieOf(
      await request(app.getHttpServer()).get('/auth/google/callback'),
      'access_token',
    );

    expect(cookie).toMatch(/HttpOnly.*|.*HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Strict/i);
    expect(cookie).toMatch(/Secure/i);
    expect(cookie).not.toContain(JWT.split('.')[0]!);
  });

  it('2fa/login abre o cookie lacrado e também aceita o formato antigo (JWT em claro) na transição', async () => {
    await boot('production');
    authService.oauthLogin.mockResolvedValue({ requires2FA: true, pendingToken: PENDING });
    authService.completeTwoFactorLogin.mockResolvedValue({ user: { id: 'u1' }, access_token: JWT });
    const sealed = cookieOf(
      await request(app.getHttpServer()).get('/auth/google/callback'),
      'oauth_2fa_pending',
    ).split(';')[0]!;

    await request(app.getHttpServer())
      .post('/auth/2fa/login')
      .set('Cookie', sealed)
      .send({ code: '123456' });
    await request(app.getHttpServer())
      .post('/auth/2fa/login')
      .set('Cookie', `oauth_2fa_pending=${PENDING}`)
      .send({ code: '123456' });

    expect(authService.completeTwoFactorLogin.mock.calls.map((c) => c[0])).toEqual([
      PENDING,
      PENDING,
    ]);
  });

  it('cookie adulterado não vira pendingToken válido (chega ao serviço só como lixo, que o verify recusa)', async () => {
    await boot('production');
    authService.completeTwoFactorLogin.mockResolvedValue({ user: { id: 'u1' }, access_token: JWT });

    await request(app.getHttpServer())
      .post('/auth/2fa/login')
      .set('Cookie', 'oauth_2fa_pending=e1.adulterado')
      .send({ code: '123456' });

    expect(typeof authService.completeTwoFactorLogin.mock.calls[0]![0]).toBe('string');
    expect(authService.completeTwoFactorLogin.mock.calls[0]![0]).not.toBe(PENDING);
  });
});
