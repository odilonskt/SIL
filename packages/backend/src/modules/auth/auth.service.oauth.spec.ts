import { UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import { AuthService } from './auth.service';
import { MailService } from '../shared/mail/mail.service';
import { PlanAccessService } from '../shared/plan-access/plan-access.service';
import { PrismaService } from '../shared/prisma/prisma.service';
import { RedisService } from '../shared/redis/redis.service';
import { AvatarStorageService } from './avatar-storage.service';
import { TwoFactorService } from './two-factor.service';
import { OAuthProfile } from './strategies/oauth-profile.interface';

// Cobre fix-oauth-account-takeover: os cenários de vínculo de conta por
// e-mail no login social, o passo de 2FA em oauthLogin e a prova de posse do
// e-mail via resetPassword. Mock do PrismaService como em auth.service.spec.ts.

type MockFn = jest.Mock;

interface PrismaMock {
  user: { findUnique: MockFn; update: MockFn; create: MockFn };
  oAuthAccount: { findUnique: MockFn; create: MockFn; deleteMany: MockFn };
  session: { create: MockFn; deleteMany: MockFn };
  auditLog: { create: MockFn; findFirst: MockFn };
  passwordResetToken: { findUnique: MockFn; update: MockFn; deleteMany: MockFn };
  oAuthLinkToken: { count: MockFn; create: MockFn };
  $transaction: MockFn;
}

function googleProfile(overrides: Partial<OAuthProfile> = {}): OAuthProfile {
  return {
    provider: 'GOOGLE',
    providerAccountId: 'google-account-1',
    email: 'vitima@example.com',
    name: 'Vítima',
    emailVerified: true,
    ...overrides,
  };
}

function unverifiedProfile(overrides: Partial<OAuthProfile> = {}): OAuthProfile {
  return {
    provider: 'GOOGLE',
    providerAccountId: 'google-account-2',
    email: 'vitima@example.com',
    name: 'Vítima',
    emailVerified: false,
    ...overrides,
  };
}

const FULL_USER = {
  id: 'user-1',
  email: 'vitima@example.com',
  name: 'Vítima',
  role: 'USER',
  profile: null,
  twoFactorEnabled: false,
  emailVerifiedAt: new Date(),
  isActive: true,
};

describe('AuthService — vínculo OAuth, 2FA no login social e reset de senha', () => {
  let service: AuthService;
  let prisma: PrismaMock;
  let jwtService: { sign: MockFn; verify: MockFn };
  let planAccess: { assignFreePlan: MockFn };
  let redis: {
    claimOnce: MockFn;
    getCounter: MockFn;
    incrementCounter: MockFn;
    deleteKeys: MockFn;
  };

  beforeEach(async () => {
    prisma = {
      user: { findUnique: jest.fn(), update: jest.fn(), create: jest.fn() },
      oAuthAccount: { findUnique: jest.fn(), create: jest.fn(), deleteMany: jest.fn() },
      session: { create: jest.fn(), deleteMany: jest.fn() },
      auditLog: { create: jest.fn(), findFirst: jest.fn() },
      passwordResetToken: { findUnique: jest.fn(), update: jest.fn(), deleteMany: jest.fn() },
      oAuthLinkToken: { count: jest.fn().mockResolvedValue(0), create: jest.fn() },
      $transaction: jest.fn((ops: Promise<unknown>[]) => Promise.all(ops)),
    };
    jwtService = {
      sign: jest.fn().mockReturnValue('signed.jwt.token'),
      verify: jest.fn(),
    };
    planAccess = { assignFreePlan: jest.fn() };
    redis = {
      claimOnce: jest.fn().mockResolvedValue(true),
      getCounter: jest.fn().mockResolvedValue(0),
      incrementCounter: jest.fn().mockResolvedValue(1),
      deleteKeys: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: PrismaService, useValue: prisma },
        { provide: JwtService, useValue: jwtService },
        { provide: ConfigService, useValue: { get: jest.fn().mockReturnValue('test-secret') } },
        {
          provide: MailService,
          useValue: {
            sendPasswordChangedEmail: jest.fn(),
            sendNewDeviceLoginEmail: jest.fn(),
            sendOAuthLinkConfirmationEmail: jest.fn(),
          },
        },
        { provide: RedisService, useValue: redis },
        { provide: PlanAccessService, useValue: planAccess },
        {
          provide: TwoFactorService,
          useValue: {
            verifyCode: jest.fn(),
            setup: jest.fn(),
            enable: jest.fn(),
            disable: jest.fn(),
          },
        },
        { provide: AvatarStorageService, useValue: { save: jest.fn(), delete: jest.fn() } },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
    prisma.auditLog.create.mockResolvedValue({});
    prisma.auditLog.findFirst.mockResolvedValue({ id: 'previous-login' });
    prisma.session.create.mockResolvedValue({});
  });

  describe('vínculo por e-mail a conta local existente', () => {
    it('pré-sequestro bloqueado: provedor verificado e conta local não verificada não vincula nem abre sessão (pede confirmação por e-mail)', async () => {
      prisma.oAuthAccount.findUnique.mockResolvedValue(null);
      prisma.user.findUnique.mockResolvedValueOnce({
        id: 'user-1',
        emailVerifiedAt: null,
        isActive: true,
      });

      await expect(service.oauthLogin(googleProfile())).resolves.toEqual({
        requiresLinkConfirmation: true,
      });

      expect(prisma.oAuthAccount.create).not.toHaveBeenCalled();
      expect(prisma.session.create).not.toHaveBeenCalled();
    });

    it('provedor não verificado nunca vincula, mesmo com a conta local verificada', async () => {
      prisma.oAuthAccount.findUnique.mockResolvedValue(null);
      prisma.user.findUnique.mockResolvedValueOnce({
        id: 'user-1',
        emailVerifiedAt: new Date(),
        isActive: true,
      });

      await expect(service.oauthLogin(unverifiedProfile())).rejects.toThrow(UnauthorizedException);

      expect(prisma.oAuthAccount.create).not.toHaveBeenCalled();
      expect(prisma.session.create).not.toHaveBeenCalled();
    });

    it('vínculo permitido quando o provedor afirma verificação e a conta local já foi verificada', async () => {
      prisma.oAuthAccount.findUnique.mockResolvedValue(null);
      prisma.user.findUnique
        .mockResolvedValueOnce({ id: 'user-1', emailVerifiedAt: new Date(), isActive: true })
        .mockResolvedValueOnce(FULL_USER);
      prisma.oAuthAccount.create.mockResolvedValue({});

      const result = await service.oauthLogin(googleProfile());

      expect(prisma.oAuthAccount.create).toHaveBeenCalledWith({
        data: { provider: 'GOOGLE', providerAccountId: 'google-account-1', userId: 'user-1' },
      });
      expect(result).toHaveProperty('access_token');
    });

    it('conta já vinculada (provedor + id do provedor) entra direto, sem reavaliar e-mail', async () => {
      prisma.oAuthAccount.findUnique.mockResolvedValue({ userId: 'user-1' });
      prisma.user.findUnique.mockResolvedValueOnce(FULL_USER);

      const result = await service.oauthLogin(googleProfile());

      expect(prisma.user.findUnique).toHaveBeenCalledTimes(1);
      expect(prisma.oAuthAccount.create).not.toHaveBeenCalled();
      expect(result).toHaveProperty('access_token');
      expect(prisma.auditLog.create).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ action: 'LOGIN' }) }),
      );
    });
  });

  describe('conta nova criada por OAuth', () => {
    it('busca e grava o e-mail do provedor normalizado (#76)', async () => {
      prisma.oAuthAccount.findUnique.mockResolvedValue(null);
      prisma.user.findUnique
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({ ...FULL_USER, id: 'new-user' });
      prisma.user.create.mockResolvedValue({ id: 'new-user' });

      await service.oauthLogin(googleProfile({ email: ' Novo@Example.COM ' }));

      expect(prisma.user.findUnique).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({ where: { email: 'novo@example.com' } }),
      );
      expect(prisma.user.create).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ email: 'novo@example.com' }) }),
      );
    });

    it('provedor verificado: a conta nova nasce com emailVerifiedAt preenchido', async () => {
      prisma.oAuthAccount.findUnique.mockResolvedValue(null);
      prisma.user.findUnique
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({ ...FULL_USER, id: 'new-user' });
      prisma.user.create.mockResolvedValue({ id: 'new-user' });

      await service.oauthLogin(googleProfile({ email: 'novo@example.com' }));

      expect(prisma.user.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ emailVerifiedAt: expect.any(Date) }),
        }),
      );
      expect(planAccess.assignFreePlan).toHaveBeenCalledWith('new-user');
    });

    it('provedor não verificado: a conta nova nasce com emailVerifiedAt nulo', async () => {
      prisma.oAuthAccount.findUnique.mockResolvedValue(null);
      prisma.user.findUnique
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({ ...FULL_USER, id: 'new-user' });
      prisma.user.create.mockResolvedValue({ id: 'new-user' });

      await service.oauthLogin(unverifiedProfile({ email: 'novo@example.com' }));

      expect(prisma.user.create).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ emailVerifiedAt: null }) }),
      );
    });
  });

  describe('2FA no login social', () => {
    it('conta com 2FA ativado devolve requires2FA em vez de abrir sessão', async () => {
      prisma.oAuthAccount.findUnique.mockResolvedValue({ userId: 'user-1' });
      prisma.user.findUnique.mockResolvedValueOnce({ ...FULL_USER, twoFactorEnabled: true });

      const result = await service.oauthLogin(googleProfile());

      expect(result).toEqual({ requires2FA: true, pendingToken: 'signed.jwt.token' });
      expect(prisma.session.create).not.toHaveBeenCalled();
    });
  });

  describe('resetPassword — prova de posse do e-mail', () => {
    function mockToken(emailVerifiedAt: Date | null) {
      prisma.passwordResetToken.findUnique.mockResolvedValue({
        id: 'token-1',
        userId: 'user-1',
        expiresAt: new Date(Date.now() + 60_000),
        usedAt: null,
        user: { emailVerifiedAt, isActive: true },
      });
    }

    it('grava emailVerifiedAt na mesma transação do reset', async () => {
      mockToken(null);

      await service.resetPassword({ token: 'raw-token', password: 'nova-senha-123' });

      expect(prisma.user.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'user-1' },
          data: expect.objectContaining({ emailVerifiedAt: expect.any(Date) }),
        }),
      );
    });

    it('apaga os vínculos OAuth quando a conta ainda não era verificada (recupera de um pré-sequestro)', async () => {
      mockToken(null);

      await service.resetPassword({ token: 'raw-token', password: 'nova-senha-123' });

      expect(prisma.oAuthAccount.deleteMany).toHaveBeenCalledWith({ where: { userId: 'user-1' } });
    });

    it('não mexe nos vínculos OAuth quando a conta já estava verificada', async () => {
      mockToken(new Date('2026-01-01'));

      await service.resetPassword({ token: 'raw-token', password: 'nova-senha-123' });

      expect(prisma.oAuthAccount.deleteMany).not.toHaveBeenCalled();
    });

    it('tudo roda numa única $transaction', async () => {
      mockToken(null);

      await service.resetPassword({ token: 'raw-token', password: 'nova-senha-123' });

      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    });
  });
});
