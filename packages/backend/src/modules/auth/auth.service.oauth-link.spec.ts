import { BadRequestException, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import { createHash } from 'crypto';
import { AuthService } from './auth.service';
import { MailService } from '../shared/mail/mail.service';
import { PlanAccessService } from '../shared/plan-access/plan-access.service';
import { PrismaService } from '../shared/prisma/prisma.service';
import { RedisService } from '../shared/redis/redis.service';
import { AvatarStorageService } from './avatar-storage.service';
import { TwoFactorService } from './two-factor.service';
import { OAuthProfile } from './strategies/oauth-profile.interface';

// Vínculo de login social por confirmação de e-mail: Google afirma e-mail verificado, mas a conta local nunca provou
// o e-mail. Nada é vinculado até o dono clicar no link; ao confirmar, senha e sessões da conta somem.

type MockFn = jest.Mock;

const EMAIL = 'vitima@example.com';
const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');

const profile: OAuthProfile = {
  provider: 'GOOGLE',
  providerAccountId: 'google-account-1',
  email: EMAIL,
  name: 'Vítima',
  emailVerified: true,
};

const USER = {
  id: 'user-1',
  email: EMAIL,
  name: 'Vítima',
  role: 'USER',
  profile: null,
  twoFactorEnabled: false,
  emailVerifiedAt: new Date(),
  isActive: true,
};

interface TxMock {
  oAuthLinkToken: { updateMany: MockFn; deleteMany: MockFn };
  oAuthAccount: { create: MockFn; deleteMany: MockFn };
  user: { update: MockFn };
  twoFactorBackupCode: { deleteMany: MockFn };
  apiKey: { updateMany: MockFn };
  session: { deleteMany: MockFn };
  passwordResetToken: { deleteMany: MockFn };
}

describe('AuthService, vínculo OAuth por confirmação de e-mail', () => {
  let service: AuthService;
  let tx: TxMock;
  let prisma: {
    user: { findUnique: MockFn };
    oAuthAccount: { findUnique: MockFn };
    oAuthLinkToken: { count: MockFn; create: MockFn; findUnique: MockFn };
    session: { create: MockFn };
    auditLog: { create: MockFn };
    $transaction: MockFn;
  };
  let mail: { sendOAuthLinkConfirmationEmail: MockFn };
  let redis: { claimOnce: MockFn; incrementCounter: MockFn };
  let jwt: { sign: MockFn };
  let logged: string[];

  beforeEach(async () => {
    tx = {
      oAuthLinkToken: {
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        deleteMany: jest.fn(),
      },
      oAuthAccount: { create: jest.fn(), deleteMany: jest.fn() },
      user: { update: jest.fn() },
      twoFactorBackupCode: { deleteMany: jest.fn() },
      apiKey: { updateMany: jest.fn() },
      session: { deleteMany: jest.fn() },
      passwordResetToken: { deleteMany: jest.fn() },
    };
    prisma = {
      user: { findUnique: jest.fn() },
      oAuthAccount: { findUnique: jest.fn().mockResolvedValue(null) },
      oAuthLinkToken: {
        count: jest.fn().mockResolvedValue(0),
        create: jest.fn(),
        findUnique: jest.fn(),
      },
      session: { create: jest.fn() },
      auditLog: { create: jest.fn() },
      $transaction: jest.fn((fn: (t: TxMock) => Promise<unknown>) => fn(tx)),
    };
    mail = { sendOAuthLinkConfirmationEmail: jest.fn().mockResolvedValue(true) };
    redis = {
      claimOnce: jest.fn().mockResolvedValue(true),
      incrementCounter: jest.fn().mockResolvedValue(1),
    };
    jwt = { sign: jest.fn().mockReturnValue('signed.jwt.token') };

    // Captura tudo o que o serviço escreve em log, para provar que e-mail e token não vazam.
    logged = [];
    const capture = (message: unknown) => void logged.push(String(message));
    jest.spyOn(Logger.prototype, 'log').mockImplementation(capture);
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(capture);
    jest.spyOn(Logger.prototype, 'error').mockImplementation(capture);

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: PrismaService, useValue: prisma },
        { provide: JwtService, useValue: jwt },
        {
          provide: ConfigService,
          useValue: {
            get: jest.fn((key: string) =>
              key === 'FRONTEND_URL' ? 'https://app.example.com' : 'test-secret',
            ),
          },
        },
        { provide: MailService, useValue: mail },
        { provide: RedisService, useValue: redis },
        { provide: PlanAccessService, useValue: { assignFreePlan: jest.fn() } },
        { provide: TwoFactorService, useValue: { verifyCode: jest.fn() } },
        { provide: AvatarStorageService, useValue: {} },
      ],
    }).compile();
    service = module.get(AuthService);
    prisma.auditLog.create.mockResolvedValue({});
    prisma.session.create.mockResolvedValue({});
  });

  afterEach(() => jest.restoreAllMocks());

  describe('oauthLogin: pedido de confirmação', () => {
    const unverifiedLocalUser = { id: 'user-1', emailVerifiedAt: null, isActive: true };

    it('Google verificado + conta local sem e-mail comprovado: grava só o hash, manda o link e não abre sessão', async () => {
      prisma.user.findUnique.mockResolvedValueOnce(unverifiedLocalUser);

      const result = await service.oauthLogin(profile);

      expect(result).toEqual({ requiresLinkConfirmation: true });
      const data = prisma.oAuthLinkToken.create.mock.calls[0][0].data;
      expect(data).toMatchObject({
        userId: 'user-1',
        provider: 'GOOGLE',
        providerAccountId: 'google-account-1',
      });
      expect(data.tokenHash).toMatch(/^[0-9a-f]{64}$/);
      expect(data.expiresAt.getTime() - Date.now()).toBeGreaterThan(29 * 60 * 1000);
      expect(data.expiresAt.getTime() - Date.now()).toBeLessThanOrEqual(30 * 60 * 1000);

      const [to, url] = mail.sendOAuthLinkConfirmationEmail.mock.calls[0];
      expect(to).toBe(EMAIL);
      const rawToken = new URL(url).searchParams.get('token') as string;
      expect(rawToken).toMatch(/^[0-9a-f]{64}$/);
      expect(sha256(rawToken)).toBe(data.tokenHash);
      expect(url).toContain('/auth/vincular?token=');

      expect(prisma.session.create).not.toHaveBeenCalled();
      expect(tx.oAuthAccount.create).not.toHaveBeenCalled();
    });

    it('Google NÃO verificado: recusa, não grava token e não envia e-mail', async () => {
      prisma.user.findUnique.mockResolvedValueOnce(unverifiedLocalUser);

      await expect(service.oauthLogin({ ...profile, emailVerified: false })).rejects.toThrow(
        'Credenciais inválidas',
      );

      expect(mail.sendOAuthLinkConfirmationEmail).not.toHaveBeenCalled();
      expect(prisma.oAuthLinkToken.create).not.toHaveBeenCalled();
    });

    it('limite de 3 e-mails por usuário por hora: o 4º pedido responde igual, sem token e sem e-mail', async () => {
      prisma.user.findUnique.mockResolvedValue(unverifiedLocalUser);
      prisma.oAuthLinkToken.count.mockResolvedValueOnce(2).mockResolvedValueOnce(3);

      await expect(service.oauthLogin(profile)).resolves.toEqual({
        requiresLinkConfirmation: true,
      });
      expect(mail.sendOAuthLinkConfirmationEmail).toHaveBeenCalledTimes(1);

      await expect(service.oauthLogin(profile)).resolves.toEqual({
        requiresLinkConfirmation: true,
      });
      expect(mail.sendOAuthLinkConfirmationEmail).toHaveBeenCalledTimes(1);
      expect(prisma.oAuthLinkToken.create).toHaveBeenCalledTimes(1);
      expect(prisma.oAuthLinkToken.count.mock.calls[0][0].where.userId).toBe('user-1');
    });

    it('falha no envio não muda a resposta e o log não traz o e-mail em claro nem o token', async () => {
      prisma.user.findUnique.mockResolvedValueOnce(unverifiedLocalUser);
      mail.sendOAuthLinkConfirmationEmail.mockRejectedValueOnce(new Error('smtp fora'));

      await expect(service.oauthLogin(profile)).resolves.toEqual({
        requiresLinkConfirmation: true,
      });

      const rawToken = new URL(
        mail.sendOAuthLinkConfirmationEmail.mock.calls[0][1],
      ).searchParams.get('token') as string;
      expect(logged.length).toBeGreaterThan(0);
      for (const line of logged) {
        expect(line).not.toContain(EMAIL);
        expect(line).not.toContain(rawToken);
      }
    });
  });

  describe('confirmOAuthLink', () => {
    const RAW = 'a'.repeat(64);
    const validRow = () => ({
      id: 'link-1',
      userId: 'user-1',
      provider: 'GOOGLE',
      providerAccountId: 'google-account-1',
      tokenHash: sha256(RAW),
      expiresAt: new Date(Date.now() + 10 * 60 * 1000),
      usedAt: null,
      user: { isActive: true },
    });

    it('token válido: vincula, marca e-mail, zera a senha, revoga sessões e resets e abre sessão', async () => {
      prisma.oAuthLinkToken.findUnique.mockResolvedValueOnce(validRow());
      prisma.user.findUnique.mockResolvedValueOnce(USER);

      const result = await service.confirmOAuthLink(RAW);

      expect(prisma.oAuthLinkToken.findUnique).toHaveBeenCalledWith({
        where: { tokenHash: sha256(RAW) },
        include: { user: { select: { isActive: true } } },
      });
      expect(tx.oAuthLinkToken.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: expect.objectContaining({ id: 'link-1', usedAt: null }) }),
      );
      expect(tx.oAuthAccount.create).toHaveBeenCalledWith({
        data: { provider: 'GOOGLE', providerAccountId: 'google-account-1', userId: 'user-1' },
      });
      expect(tx.user.update).toHaveBeenCalledWith({
        where: { id: 'user-1' },
        data: {
          password: null,
          emailVerifiedAt: expect.any(Date),
          twoFactorSecret: null,
          twoFactorEnabled: false,
        },
      });
      // Pré-sequestro: 2FA, chaves de API e outros vínculos OAuth do invasor saem junto.
      expect(tx.twoFactorBackupCode.deleteMany).toHaveBeenCalledWith({
        where: { userId: 'user-1' },
      });
      expect(tx.apiKey.updateMany).toHaveBeenCalledWith({
        where: { userId: 'user-1', revokedAt: null },
        data: { revokedAt: expect.any(Date) },
      });
      expect(tx.oAuthAccount.deleteMany).toHaveBeenCalledWith({ where: { userId: 'user-1' } });
      expect(tx.oAuthAccount.deleteMany.mock.invocationCallOrder[0]).toBeLessThan(
        tx.oAuthAccount.create.mock.invocationCallOrder[0],
      );
      expect(tx.session.deleteMany).toHaveBeenCalledWith({ where: { userId: 'user-1' } });
      expect(tx.passwordResetToken.deleteMany).toHaveBeenCalledWith({
        where: { userId: 'user-1' },
      });
      expect(result).toHaveProperty('access_token');
      // A sessão nova é criada depois da revogação: ordem da transação antes do `session.create`.
      expect(tx.session.deleteMany.mock.invocationCallOrder[0]).toBeLessThan(
        prisma.session.create.mock.invocationCallOrder[0],
      );
    });

    it('2FA continua exigido depois do vínculo: devolve o desafio, sem sessão', async () => {
      prisma.oAuthLinkToken.findUnique.mockResolvedValueOnce(validRow());
      prisma.user.findUnique.mockResolvedValueOnce({ ...USER, twoFactorEnabled: true });

      const result = await service.confirmOAuthLink(RAW);

      expect(result).toEqual({ requires2FA: true, pendingToken: 'signed.jwt.token' });
      expect(prisma.session.create).not.toHaveBeenCalled();
    });

    it.each([
      ['inexistente ou adulterado', () => null],
      ['expirado', () => ({ ...validRow(), expiresAt: new Date(Date.now() - 1000) })],
      ['já usado', () => ({ ...validRow(), usedAt: new Date() })],
    ])('token %s: mesma resposta genérica, sem tocar a conta', async (_name, row) => {
      prisma.oAuthLinkToken.findUnique.mockResolvedValueOnce(row());

      const error = await service.confirmOAuthLink(RAW).catch((e: unknown) => e);

      expect(error).toBeInstanceOf(BadRequestException);
      expect((error as BadRequestException).message).toBe('Link inválido ou expirado');
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('reuso concorrente (token já consumido na transação): mesma resposta e nada é vinculado', async () => {
      prisma.oAuthLinkToken.findUnique.mockResolvedValueOnce(validRow());
      tx.oAuthLinkToken.updateMany.mockResolvedValueOnce({ count: 0 });

      await expect(service.confirmOAuthLink(RAW)).rejects.toThrow('Link inválido ou expirado');
      expect(tx.oAuthAccount.create).not.toHaveBeenCalled();
      expect(tx.user.update).not.toHaveBeenCalled();
    });

    it('token de outro usuário: conta do Google já vinculada a outro usuário falha com a mesma resposta e não zera a senha', async () => {
      prisma.oAuthLinkToken.findUnique.mockResolvedValueOnce(validRow());
      tx.oAuthAccount.create.mockRejectedValueOnce(new Error('Unique constraint failed'));

      const error = await service.confirmOAuthLink(RAW).catch((e: unknown) => e);

      expect(error).toBeInstanceOf(BadRequestException);
      expect((error as BadRequestException).message).toBe('Link inválido ou expirado');
      expect(tx.user.update).not.toHaveBeenCalled();
      expect(prisma.session.create).not.toHaveBeenCalled();
    });

    it('limite de tentativas por token: a 6ª falha sem nem consultar o banco', async () => {
      redis.incrementCounter.mockResolvedValueOnce(6);

      await expect(service.confirmOAuthLink(RAW)).rejects.toThrow('Link inválido ou expirado');
      expect(prisma.oAuthLinkToken.findUnique).not.toHaveBeenCalled();
      // A chave do contador carrega só o hash do token, nunca o token.
      expect(redis.incrementCounter.mock.calls[0][0]).not.toContain(RAW);
    });

    it('nenhum log traz o token', async () => {
      prisma.oAuthLinkToken.findUnique.mockResolvedValueOnce(validRow());
      tx.oAuthAccount.create.mockRejectedValueOnce(new Error('Unique constraint failed'));

      await service.confirmOAuthLink(RAW).catch(() => undefined);

      for (const line of logged) {
        expect(line).not.toContain(RAW);
        expect(line).not.toContain(EMAIL);
      }
    });
  });
});
