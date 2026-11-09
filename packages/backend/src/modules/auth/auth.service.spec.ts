import {
  BadRequestException,
  ConflictException,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import { AuthService } from './auth.service';
import { MailService } from '../shared/mail/mail.service';
import { PlanAccessService } from '../shared/plan-access/plan-access.service';
import { PrismaService } from '../shared/prisma/prisma.service';
import { AvatarStorageService } from './avatar-storage.service';
import { TwoFactorService } from './two-factor.service';
import { hashPassword } from './utils/password.util';

type MockFn = jest.Mock;

interface PrismaMock {
  user: { findUnique: MockFn; update: MockFn; create: MockFn };
  referralCode: { findUnique: MockFn };
  referralSignup: { create: MockFn };
  oAuthAccount: { findUnique: MockFn; create: MockFn };
  session: { create: MockFn; findFirst: MockFn; deleteMany: MockFn };
  auditLog: { create: MockFn; findFirst: MockFn };
}

describe('AuthService', () => {
  let service: AuthService;
  let prisma: PrismaMock;
  let mailService: { sendPasswordChangedEmail: MockFn; sendNewDeviceLoginEmail: MockFn };
  let twoFactorService: { verifyCode: MockFn };
  let jwtService: { sign: MockFn; verify: MockFn };
  let configGet: MockFn;

  beforeEach(async () => {
    prisma = {
      user: { findUnique: jest.fn(), update: jest.fn(), create: jest.fn() },
      referralCode: { findUnique: jest.fn() },
      referralSignup: { create: jest.fn() },
      oAuthAccount: { findUnique: jest.fn(), create: jest.fn() },
      session: { create: jest.fn(), findFirst: jest.fn(), deleteMany: jest.fn() },
      auditLog: { create: jest.fn(), findFirst: jest.fn() },
    };
    mailService = {
      sendPasswordChangedEmail: jest.fn(),
      sendNewDeviceLoginEmail: jest.fn(),
    };
    twoFactorService = { verifyCode: jest.fn() };
    configGet = jest.fn().mockReturnValue('test-secret');
    jwtService = {
      sign: jest.fn().mockReturnValue('signed.jwt.token'),
      verify: jest.fn().mockReturnValue({ sub: 'user-1', purpose: '2fa-pending' }),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: PrismaService, useValue: prisma },
        { provide: JwtService, useValue: jwtService },
        { provide: ConfigService, useValue: { get: configGet } },
        { provide: MailService, useValue: mailService },
        { provide: PlanAccessService, useValue: { assignFreePlan: jest.fn() } },
        {
          provide: TwoFactorService,
          useValue: {
            ...twoFactorService,
            setup: jest.fn(),
            enable: jest.fn(),
            disable: jest.fn(),
          },
        },
        {
          provide: AvatarStorageService,
          useValue: { save: jest.fn(), delete: jest.fn() },
        },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
    prisma.auditLog.create.mockResolvedValue({});
    prisma.auditLog.findFirst.mockResolvedValue({ id: 'previous-login' });
    prisma.session.create.mockResolvedValue({});
  });

  describe('login', () => {
    it('rejeita quando o usuário não existe', async () => {
      prisma.user.findUnique.mockResolvedValue(null);

      await expect(
        service.login({ email: 'ghost@example.com', password: 'whatever' }),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('rejeita quando a senha está incorreta', async () => {
      const passwordHash = await hashPassword('senha-correta');
      prisma.user.findUnique.mockResolvedValue({
        id: 'user-1',
        email: 'user@example.com',
        password: passwordHash,
        role: 'USER',
        name: 'User',
      });

      await expect(
        service.login({ email: 'user@example.com', password: 'senha-errada' }),
      ).rejects.toThrow(UnauthorizedException);
      expect(prisma.session.create).not.toHaveBeenCalled();
    });

    it('nunca retorna o hash de senha nem o segredo de 2FA no resultado de um login válido', async () => {
      const passwordHash = await hashPassword('senha-correta');
      prisma.user.findUnique.mockResolvedValue({
        id: 'user-1',
        email: 'user@example.com',
        password: passwordHash,
        role: 'USER',
        name: 'User',
        twoFactorSecret: 'encrypted-secret-ciphertext',
        twoFactorEnabled: false,
      });

      const result = await service.login({
        email: 'user@example.com',
        password: 'senha-correta',
      });

      if (!('access_token' in result)) {
        throw new Error('esperava um login concluído, não um pedido de 2FA');
      }

      expect(result.user).not.toHaveProperty('password');
      expect(result.user).not.toHaveProperty('twoFactorSecret');
      expect(result.access_token).toBe('signed.jwt.token');
      expect(prisma.session.create).toHaveBeenCalledTimes(1);
    });

    it('pede o código de 2FA em vez de abrir sessão quando a conta tem 2FA ativado', async () => {
      const passwordHash = await hashPassword('senha-correta');
      prisma.user.findUnique.mockResolvedValue({
        id: 'user-1',
        email: 'user@example.com',
        password: passwordHash,
        role: 'USER',
        name: 'User',
        twoFactorEnabled: true,
      });

      const result = await service.login({
        email: 'user@example.com',
        password: 'senha-correta',
      });

      expect(result).toEqual({ requires2FA: true, pendingToken: 'signed.jwt.token' });
      expect(prisma.session.create).not.toHaveBeenCalled();
    });

    it('avisa por e-mail quando o login vem de um IP/dispositivo nunca visto antes', async () => {
      const passwordHash = await hashPassword('senha-correta');
      prisma.user.findUnique.mockResolvedValue({
        id: 'user-1',
        email: 'user@example.com',
        password: passwordHash,
        role: 'USER',
        name: 'User',
      });
      prisma.auditLog.findFirst.mockResolvedValue(null);

      await service.login(
        { email: 'user@example.com', password: 'senha-correta' },
        { ip: '203.0.113.9', userAgent: 'novo-dispositivo' },
      );

      expect(mailService.sendNewDeviceLoginEmail).toHaveBeenCalledWith('user@example.com', {
        ip: '203.0.113.9',
        userAgent: 'novo-dispositivo',
      });
      expect(prisma.auditLog.create).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ action: 'NEW_DEVICE_LOGIN' }) }),
      );
    });

    it('não avisa por e-mail quando o IP/dispositivo já apareceu num login anterior', async () => {
      const passwordHash = await hashPassword('senha-correta');
      prisma.user.findUnique.mockResolvedValue({
        id: 'user-1',
        email: 'user@example.com',
        password: passwordHash,
        role: 'USER',
        name: 'User',
      });
      prisma.auditLog.findFirst.mockResolvedValue({ id: 'previous-login' });

      await service.login(
        { email: 'user@example.com', password: 'senha-correta' },
        { ip: '203.0.113.9', userAgent: 'dispositivo-conhecido' },
      );

      expect(mailService.sendNewDeviceLoginEmail).not.toHaveBeenCalled();
    });
  });

  describe('emissão de sessão', () => {
    const credentials = { email: 'user@example.com', password: 'senha-correta' };

    beforeEach(async () => {
      prisma.user.findUnique.mockResolvedValue({
        id: 'user-1',
        email: credentials.email,
        password: await hashPassword(credentials.password),
        role: 'USER',
        name: 'User',
        twoFactorEnabled: false,
      });
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    async function loginToken(): Promise<string> {
      const result = await service.login(credentials);
      if (!('access_token' in result)) {
        throw new Error('esperava um login concluído, não um pedido de 2FA');
      }
      return result.access_token;
    }

    function storedSessionHashes(): string[] {
      return prisma.session.create.mock.calls.map(([args]) => args.data.token);
    }

    it('dois logins consecutivos do mesmo usuário recebem jti distintos e gravam hashes distintos', async () => {
      jwtService.sign.mockImplementation((payload: { jti: string }) => `token-${payload.jti}`);

      await loginToken();
      await loginToken();

      const [first, second] = jwtService.sign.mock.calls.map(([payload]) => payload.jti);
      expect(first).toEqual(expect.any(String));
      expect(first).not.toBe(second);
      const hashes = storedSessionHashes();
      expect(hashes).toHaveLength(2);
      expect(hashes[0]).not.toBe(hashes[1]);
    });

    it('sem JWT_EXPIRATION o JWT e a sessao duram 7 dias', async () => {
      jest.useFakeTimers({
        now: new Date('2026-10-26T12:00:00.000Z'),
        doNotFake: ['setImmediate', 'nextTick'],
      });
      await loginToken();

      expect(jwtService.sign.mock.calls[0][1]).toMatchObject({ expiresIn: '7d' });
      expect(prisma.session.create.mock.calls[0][0].data.expiresAt).toEqual(
        new Date('2026-11-02T12:00:00.000Z'),
      );
    });

    it('JWT_EXPIRATION customizada vale para o JWT e para a sessao', async () => {
      configGet.mockImplementation((key: string) =>
        key === 'JWT_EXPIRATION' ? '1h' : 'test-secret',
      );
      jest.useFakeTimers({
        now: new Date('2026-10-26T12:00:00.000Z'),
        doNotFake: ['setImmediate', 'nextTick'],
      });
      await loginToken();

      expect(jwtService.sign.mock.calls[0][1]).toMatchObject({ expiresIn: '1h' });
      expect(prisma.session.create.mock.calls[0][0].data.expiresAt).toEqual(
        new Date('2026-10-26T13:00:00.000Z'),
      );
    });

    it('com o JwtService real, dois logins no mesmo segundo geram tokens diferentes', async () => {
      const realJwt = new JwtService();
      jwtService.sign.mockImplementation((payload, options) => realJwt.sign(payload, options));
      // Congela o relógio: `iat` sai idêntico nas duas emissões, como em dois logins no mesmo segundo.
      jest.useFakeTimers({
        now: new Date('2026-10-26T12:00:00.000Z'),
        doNotFake: ['setImmediate', 'nextTick'],
      });

      const [first, second] = [await loginToken(), await loginToken()];

      expect(first).not.toBe(second);
      const hashes = storedSessionHashes();
      expect(new Set(hashes).size).toBe(2);
      // Controle: sem `jti`, o mesmo payload no mesmo segundo produz exatamente o mesmo token (a causa do bug).
      const payload = { email: credentials.email, sub: 'user-1', role: 'USER', name: 'User' };
      const signOptions = { expiresIn: '7d' as const, secret: 'test-secret' };
      expect(realJwt.sign(payload, signOptions)).toBe(realJwt.sign(payload, signOptions));
    });
  });

  describe('completeTwoFactorLogin', () => {
    it('rejeita quando o código de 2FA está incorreto', async () => {
      twoFactorService.verifyCode.mockResolvedValue(false);

      await expect(service.completeTwoFactorLogin('signed.jwt.token', '000000')).rejects.toThrow(
        UnauthorizedException,
      );
      expect(prisma.session.create).not.toHaveBeenCalled();
    });

    it('abre a sessão quando o código de 2FA está correto', async () => {
      twoFactorService.verifyCode.mockResolvedValue(true);
      prisma.user.findUnique.mockResolvedValue({
        id: 'user-1',
        email: 'user@example.com',
        password: await hashPassword('senha-correta'),
        role: 'USER',
        name: 'User',
      });

      const result = await service.completeTwoFactorLogin('signed.jwt.token', '123456');

      if (!('access_token' in result)) {
        throw new Error('esperava login concluído');
      }
      expect(result.access_token).toBe('signed.jwt.token');
      expect(prisma.session.create).toHaveBeenCalledTimes(1);
    });
  });

  describe('register', () => {
    it('rejeita cadastro com e-mail já existente', async () => {
      prisma.user.findUnique.mockResolvedValue({ id: 'existing-user' });

      await expect(
        service.register({ email: 'dup@example.com', password: 'x', name: 'Dup' }),
      ).rejects.toThrow(ConflictException);
    });

    describe('indicação (ref)', () => {
      const register = (ref?: string) =>
        service.register({ email: 'new@example.com', password: 'secret1', name: 'New', ref });

      beforeEach(() => {
        prisma.user.findUnique.mockResolvedValue(null);
        prisma.user.create.mockResolvedValue({ id: 'new-user', profile: null });
        prisma.session.create.mockResolvedValue({});
        prisma.auditLog.create.mockResolvedValue({});
      });

      it('grava ReferralSignup com ref de código ativo de outro usuário', async () => {
        prisma.referralCode.findUnique.mockResolvedValue({
          id: 'code-1',
          userId: 'owner',
          active: true,
        });
        await register('ABCDEFGH');
        expect(prisma.referralSignup.create).toHaveBeenCalledWith({
          data: { referredUserId: 'new-user', referralCodeId: 'code-1' },
        });
      });

      it('bloqueia auto-indicação', async () => {
        prisma.referralCode.findUnique.mockResolvedValue({
          id: 'code-1',
          userId: 'new-user',
          active: true,
        });
        await register('ABCDEFGH');
        expect(prisma.referralSignup.create).not.toHaveBeenCalled();
      });

      it.each([null, { id: 'code-1', userId: 'owner', active: false }])(
        'ref inexistente ou inativo (%j) conclui o cadastro sem signup',
        async (found) => {
          prisma.referralCode.findUnique.mockResolvedValue(found);
          await expect(register('ABCDEFGH')).resolves.toHaveProperty('access_token');
          expect(prisma.referralSignup.create).not.toHaveBeenCalled();
        },
      );

      it('falha ao gravar a indicação não quebra o cadastro', async () => {
        prisma.referralCode.findUnique.mockRejectedValue(new Error('db'));
        await expect(register('ABCDEFGH')).resolves.toHaveProperty('access_token');
      });

      it('sem ref não consulta indicação', async () => {
        await register();
        expect(prisma.referralCode.findUnique).not.toHaveBeenCalled();
      });
    });
  });

  describe('oauthLogin', () => {
    it('cria o usuário novo sem capturar ref: nenhum ReferralSignup (limite do v1)', async () => {
      prisma.oAuthAccount.findUnique.mockResolvedValue(null);
      prisma.user.findUnique
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({ id: 'oauth-user', profile: null });
      prisma.user.create.mockResolvedValue({ id: 'oauth-user' });
      prisma.session.create.mockResolvedValue({});
      prisma.auditLog.create.mockResolvedValue({});

      await expect(
        service.oauthLogin({
          provider: 'google',
          providerAccountId: 'g-1',
          email: 'o@example.com',
          name: 'O',
        } as never),
      ).resolves.toHaveProperty('access_token');

      expect(prisma.user.create).toHaveBeenCalled();
      expect(prisma.referralCode.findUnique).not.toHaveBeenCalled();
      expect(prisma.referralSignup.create).not.toHaveBeenCalled();
    });
  });

  describe('isSessionActive', () => {
    it('retorna false quando não existe sessão correspondente', async () => {
      prisma.session.findFirst.mockResolvedValue(null);
      await expect(service.isSessionActive('some-token')).resolves.toBe(false);
    });

    it('retorna true quando existe uma sessão não expirada', async () => {
      prisma.session.findFirst.mockResolvedValue({ id: 'session-1' });
      await expect(service.isSessionActive('some-token')).resolves.toBe(true);
    });
  });

  describe('changePassword', () => {
    it('rejeita quando a senha atual está incorreta', async () => {
      const passwordHash = await hashPassword('senha-atual');
      prisma.user.findUnique.mockResolvedValue({
        id: 'user-1',
        email: 'user@example.com',
        password: passwordHash,
      });

      await expect(
        service.changePassword('user-1', {
          currentPassword: 'senha-errada',
          newPassword: 'nova-senha',
        }),
      ).rejects.toThrow(UnauthorizedException);
      expect(prisma.user.update).not.toHaveBeenCalled();
    });

    it('rejeita contas OAuth sem senha definida', async () => {
      prisma.user.findUnique.mockResolvedValue({
        id: 'user-1',
        email: 'x@example.com',
        password: null,
      });

      await expect(
        service.changePassword('user-1', {
          currentPassword: 'qualquer',
          newPassword: 'nova-senha',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('revoga as outras sessões e envia o e-mail de segurança ao trocar a senha com sucesso', async () => {
      const passwordHash = await hashPassword('senha-atual');
      prisma.user.findUnique.mockResolvedValue({
        id: 'user-1',
        email: 'user@example.com',
        password: passwordHash,
      });
      prisma.user.update.mockResolvedValue({});
      prisma.session.deleteMany.mockResolvedValue({ count: 2 });

      await service.changePassword(
        'user-1',
        { currentPassword: 'senha-atual', newPassword: 'senha-nova' },
        {},
        'current-token',
      );

      expect(prisma.session.deleteMany).toHaveBeenCalledWith({
        where: { userId: 'user-1', token: { not: expect.any(String) } },
      });
      expect(mailService.sendPasswordChangedEmail).toHaveBeenCalledWith('user@example.com');
    });

    it('não devolve 500 quando o e-mail de aviso falha: a senha já foi trocada e as outras sessões já caíram', async () => {
      const passwordHash = await hashPassword('senha-atual');
      prisma.user.findUnique.mockResolvedValue({
        id: 'user-1',
        email: 'user@example.com',
        password: passwordHash,
      });
      prisma.user.update.mockResolvedValue({});
      prisma.session.deleteMany.mockResolvedValue({ count: 1 });
      mailService.sendPasswordChangedEmail.mockRejectedValue(
        new Error('550 <user@example.com>: Recipient address rejected'),
      );
      const logSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation();

      await expect(
        service.changePassword(
          'user-1',
          { currentPassword: 'senha-atual', newPassword: 'senha-nova' },
          {},
          'current-token',
        ),
      ).resolves.toEqual({ message: 'Senha alterada com sucesso' });

      expect(prisma.user.update).toHaveBeenCalledTimes(1);
      expect(prisma.session.deleteMany).toHaveBeenCalledTimes(1);
      expect(logSpy).toHaveBeenCalledTimes(1);
      expect(String(logSpy.mock.calls[0][0])).not.toContain('user@example.com');
      logSpy.mockRestore();
    });
  });
});
