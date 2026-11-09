import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportModule } from '@nestjs/passport';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { PrismaService } from '../shared/prisma/prisma.service';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { FacebookStrategy } from './strategies/facebook.strategy';
import { GoogleStrategy } from './strategies/google.strategy';
import { MicrosoftStrategy } from './strategies/microsoft.strategy';
import { TwoFactorService } from './two-factor.service';

// fix-oauth-account-takeover, tasks 2.6/3.3: contrato HTTP do início do
// fluxo OAuth. Sem isto, `state` (e PKCE no Google) não protegem contra
// login CSRF (design.md Decisão 3) — o valor tem que estar amarrado, por
// cookie httpOnly, ao MESMO navegador que inicia e que completa o fluxo.
// Real: PassportModule, as três strategies, os guards via @UseGuards do
// controller, cookie-parser e o ValidationPipe global. Mocado: Prisma (sem
// Postgres) e o AuthService (a lógica de vínculo já tem spec própria em
// auth.service.oauth.spec.ts).

const CONFIG: Record<string, string> = {
  GOOGLE_CLIENT_ID: 'google-client-id',
  GOOGLE_CLIENT_SECRET: 'google-client-secret',
  GOOGLE_CALLBACK_URL: 'http://localhost:3001/api/v1/auth/google/callback',
  META_APP_ID: 'meta-app-id',
  META_APP_SECRET: 'meta-app-secret',
  META_CALLBACK_URL: 'http://localhost:3001/api/v1/auth/meta/callback',
  MICROSOFT_CLIENT_ID: 'ms-client-id',
  MICROSOFT_CLIENT_SECRET: 'ms-client-secret',
  MICROSOFT_CALLBACK_URL: 'http://localhost:3001/api/v1/auth/microsoft/callback',
  NODE_ENV: 'test',
  FRONTEND_URL: 'http://localhost:3000',
};

describe('Contrato HTTP do fluxo OAuth — state/PKCE em cookie httpOnly', () => {
  let app: INestApplication;
  let prisma: { oAuthAccount: { findUnique: jest.Mock }; user: { findUnique: jest.Mock } };
  let authService: { oauthLogin: jest.Mock };

  beforeAll(async () => {
    prisma = {
      oAuthAccount: { findUnique: jest.fn() },
      user: { findUnique: jest.fn() },
    };
    authService = { oauthLogin: jest.fn() };

    const moduleRef = await Test.createTestingModule({
      imports: [PassportModule],
      controllers: [AuthController],
      providers: [
        GoogleStrategy,
        FacebookStrategy,
        MicrosoftStrategy,
        { provide: ConfigService, useValue: { get: (key: string) => CONFIG[key] } },
        { provide: AuthService, useValue: authService },
        { provide: TwoFactorService, useValue: {} },
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    app.use(cookieParser());
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  const http = () => request(app.getHttpServer());

  it('GET /auth/google redireciona com state e PKCE (code_challenge S256), e grava o cookie httpOnly', async () => {
    const res = await http().get('/api/v1/auth/google');

    expect(res.status).toBe(302);
    const location = new URL(res.headers.location);
    expect(location.searchParams.get('state')).toEqual(expect.any(String));
    expect(location.searchParams.get('state')?.length).toBeGreaterThan(10);
    expect(location.searchParams.get('code_challenge')).toEqual(expect.any(String));
    expect(location.searchParams.get('code_challenge_method')).toBe('S256');

    const setCookie = res.headers['set-cookie'] as unknown as string[];
    const txCookie = setCookie.find((c) => c.startsWith('oauth_tx_google='));
    expect(txCookie).toBeDefined();
    expect(txCookie).toMatch(/HttpOnly/i);
  });

  it('GET /auth/meta redireciona com state mas sem PKCE (Meta não suporta, ver proposal.md), e grava o cookie httpOnly', async () => {
    const res = await http().get('/api/v1/auth/meta');

    expect(res.status).toBe(302);
    const location = new URL(res.headers.location);
    expect(location.searchParams.get('state')).toEqual(expect.any(String));
    expect(location.searchParams.get('code_challenge')).toBeNull();

    const setCookie = res.headers['set-cookie'] as unknown as string[];
    const txCookie = setCookie.find((c) => c.startsWith('oauth_tx_meta='));
    expect(txCookie).toBeDefined();
    expect(txCookie).toMatch(/HttpOnly/i);
  });

  it('callback sem o cookie de state responde 401 e não toca o Prisma nem o AuthService', async () => {
    const res = await http().get('/api/v1/auth/google/callback?code=any-code&state=forged-state');

    expect(res.status).toBe(401);
    expect(prisma.oAuthAccount.findUnique).not.toHaveBeenCalled();
    expect(prisma.user.findUnique).not.toHaveBeenCalled();
    expect(authService.oauthLogin).not.toHaveBeenCalled();
  });
});
