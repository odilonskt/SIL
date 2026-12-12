import { BadRequestException, Logger, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import { Prisma } from '../../../generated/prisma/client';
import { AuthService } from './auth.service';
import { MailService } from '../shared/mail/mail.service';
import { PlanAccessService } from '../shared/plan-access/plan-access.service';
import { PrismaService } from '../shared/prisma/prisma.service';
import { RedisService } from '../shared/redis/redis.service';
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
  let mailService: {
    sendPasswordChangedEmail: MockFn;
    sendNewDeviceLoginEmail: MockFn;
    sendEmailVerificationEmail: MockFn;
    sendAccountExistsEmail: MockFn;
  };
  let twoFactorService: { verifyCode: MockFn };
  let jwtService: { sign: MockFn; verify: MockFn };
  let assignFreePlan: MockFn;
  let redis: {
    claimOnce: MockFn;
    getCounter: MockFn;
    incrementCounter: MockFn;
    deleteKeys: MockFn;
  };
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
      sendEmailVerificationEmail: jest.fn(),
      sendAccountExistsEmail: jest.fn(),
    };
    twoFactorService = { verifyCode: jest.fn() };
    assignFreePlan = jest.fn();
    redis = {
      claimOnce: jest.fn().mockResolvedValue(true),
      getCounter: jest.fn().mockResolvedValue(0),
      incrementCounter: jest.fn().mockResolvedValue(1),
      deleteKeys: jest.fn(),
    };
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
        { provide: RedisService, useValue: redis },
        { provide: PlanAccessService, useValue: { assignFreePlan } },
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
        emailVerifiedAt: new Date(),
        role: 'USER',
        name: 'User',
      });

      await expect(
        service.login({ email: 'user@example.com', password: 'senha-errada' }),
      ).rejects.toThrow(UnauthorizedException);
      expect(prisma.session.create).not.toHaveBeenCalled();
    });

    describe('trava por erros de senha (e-mail + IP)', () => {
      const ATTACKER = { ip: '198.51.100.7' };
      const VICTIM = { ip: '203.0.113.9' };
      const store = new Map<string, number>();

      beforeEach(() => {
        store.clear();
        redis.getCounter.mockImplementation(async (k: string) => store.get(k) ?? 0);
        redis.incrementCounter.mockImplementation(async (k: string) => {
          store.set(k, (store.get(k) ?? 0) + 1);
          return store.get(k);
        });
        redis.deleteKeys.mockImplementation(async (...ks: string[]) =>
          ks.forEach((k) => store.delete(k)),
        );
      });

      it('um IP que erra a senha 10 vezes é bloqueado, mas a vítima em outro IP ainda entra', async () => {
        const passwordHash = await hashPassword('senha-correta');
        prisma.user.findUnique.mockResolvedValue({
          id: 'user-1',
          email: 'user@example.com',
          password: passwordHash,
          emailVerifiedAt: new Date(),
          role: 'USER',
          name: 'User',
        });
        const wrong = { email: 'user@example.com', password: 'senha-errada' };
        for (let i = 0; i < 10; i++) {
          await expect(service.login(wrong, ATTACKER)).rejects.toThrow(UnauthorizedException);
        }
        // 11ª tentativa do atacante: travada antes de consultar o usuário
        prisma.user.findUnique.mockClear();
        await expect(service.login(wrong, ATTACKER)).rejects.toMatchObject({ status: 429 });
        expect(prisma.user.findUnique).not.toHaveBeenCalled();
        // mesmo com a senha certa o atacante segue travado; a vítima (outro IP) entra normalmente
        await expect(
          service.login({ email: 'user@example.com', password: 'senha-correta' }, ATTACKER),
        ).rejects.toMatchObject({ status: 429 });
        const ok = await service.login(
          { email: 'user@example.com', password: 'senha-correta' },
          VICTIM,
        );
        expect(ok).toHaveProperty('access_token');
      });

      it('e-mail inexistente e senha errada gastam o mesmo contador e dão a mesma resposta (sem enumeração)', async () => {
        prisma.user.findUnique.mockResolvedValue(null);
        await expect(
          service.login({ email: 'ghost@example.com', password: 'x' }, ATTACKER),
        ).rejects.toMatchObject({ message: 'Credenciais inválidas' });
        // dois contadores (e-mail+IP e o teto só por e-mail), nenhum com e-mail ou IP em claro
        const keys = [...store.keys()];
        expect(keys).toHaveLength(2);
        keys.forEach((k) => expect(k).not.toMatch(/ghost|198\.51/));
        expect(keys.some((k) => k.split(':').length === 3)).toBe(true); // chave antiga (só e-mail) preservada
      });

      it('teto só por e-mail (ataque distribuído) trava qualquer IP e sucesso zera os dois contadores', async () => {
        const passwordHash = await hashPassword('senha-correta');
        prisma.user.findUnique.mockResolvedValue({
          id: 'user-1',
          email: 'user@example.com',
          password: passwordHash,
          emailVerifiedAt: new Date(),
          role: 'USER',
          name: 'User',
        });
        await service
          .login({ email: 'user@example.com', password: 'senha-errada' }, VICTIM)
          .catch(() => undefined);
        const [legacyKey] = [...store.keys()].filter((k) => k.split(':').length === 3);
        store.set(legacyKey, 50);
        await expect(
          service.login({ email: 'user@example.com', password: 'senha-correta' }, VICTIM),
        ).rejects.toMatchObject({ status: 429 });
        store.set(legacyKey, 3);
        await service.login({ email: 'user@example.com', password: 'senha-correta' }, VICTIM);
        expect([...store.keys()]).toHaveLength(0);
      });
    });

    it('nunca retorna o hash de senha nem o segredo de 2FA no resultado de um login válido', async () => {
      const passwordHash = await hashPassword('senha-correta');
      prisma.user.findUnique.mockResolvedValue({
        id: 'user-1',
        email: 'user@example.com',
        password: passwordHash,
        emailVerifiedAt: new Date(),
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
        emailVerifiedAt: new Date(),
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
        emailVerifiedAt: new Date(),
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
        emailVerifiedAt: new Date(),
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
        emailVerifiedAt: new Date(),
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
        emailVerifiedAt: new Date(),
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

    describe('pendingToken de uso único (#809)', () => {
      const verifiedUser = () => ({
        id: 'user-1',
        email: 'user@example.com',
        password: 'x',
        emailVerifiedAt: new Date(),
        role: 'USER',
        name: 'User',
      });

      it('emite o pendingToken com jti único', async () => {
        prisma.user.findUnique.mockResolvedValue({
          ...verifiedUser(),
          password: await hashPassword('senha-correta'),
          twoFactorEnabled: true,
        });

        await service.login({ email: 'user@example.com', password: 'senha-correta' });

        expect(jwtService.sign).toHaveBeenCalledWith(
          { sub: 'user-1', purpose: '2fa-pending' },
          expect.objectContaining({ jwtid: expect.any(String), expiresIn: '5m' }),
        );
      });

      it('consome o jti só depois do código válido, com TTL = vida restante', async () => {
        const exp = Math.floor(Date.now() / 1000) + 120;
        jwtService.verify.mockReturnValue({
          sub: 'user-1',
          purpose: '2fa-pending',
          jti: 'j1',
          exp,
        });
        twoFactorService.verifyCode.mockResolvedValue(true);
        prisma.user.findUnique.mockResolvedValue(verifiedUser());

        await service.completeTwoFactorLogin('t', '123456');

        const [key, ttl] = redis.claimOnce.mock.calls.find(([k]) => k === 'auth:2fa-jti:j1') ?? [];
        expect(key).toBe('auth:2fa-jti:j1');
        expect(ttl).toBeGreaterThan(115);
        expect(ttl).toBeLessThanOrEqual(120);
      });

      it('segunda apresentação do mesmo token falha com a resposta genérica e sem sessão', async () => {
        jwtService.verify.mockReturnValue({
          sub: 'user-1',
          purpose: '2fa-pending',
          jti: 'j1',
          exp: Math.floor(Date.now() / 1000) + 60,
        });
        twoFactorService.verifyCode.mockResolvedValue(true);
        redis.claimOnce.mockResolvedValue(false);

        await expect(service.completeTwoFactorLogin('t', '123456')).rejects.toThrow(
          'Sessão de verificação expirada, faça login novamente',
        );
        expect(prisma.session.create).not.toHaveBeenCalled();
      });

      it('código errado não consome o jti e conta no contador de erros', async () => {
        jwtService.verify.mockReturnValue({
          sub: 'user-1',
          purpose: '2fa-pending',
          jti: 'j1',
          exp: Math.floor(Date.now() / 1000) + 60,
        });
        twoFactorService.verifyCode.mockResolvedValue(false);

        await expect(service.completeTwoFactorLogin('t', '000000')).rejects.toThrow(
          UnauthorizedException,
        );
        expect(redis.claimOnce).not.toHaveBeenCalled();
        // Duas chaves: por conta + IP (hash, nunca o IP em claro) e por conta.
        const keys = redis.incrementCounter.mock.calls.map(([k]) => k as string);
        expect(keys).toContain('auth:2fa-failures:user-1');
        expect(keys.some((k) => /^auth:2fa-failures:user-1:[0-9a-f]{64}$/.test(k))).toBe(true);
        expect(keys.join('')).not.toContain('unknown');
      });

      // Redis em memória só para estes testes: INCR com contador real e DEL.
      const statefulCounters = () => {
        const counts = new Map<string, number>();
        redis.incrementCounter.mockImplementation(async (k: string) => {
          counts.set(k, (counts.get(k) ?? 0) + 1);
          return counts.get(k);
        });
        redis.deleteKeys.mockImplementation(async (...ks: string[]) => {
          ks.forEach((k) => counts.delete(k));
        });
        return counts;
      };

      it('bloqueia com 429 o IP que passou de 10 tentativas, sem conferir o código', async () => {
        redis.incrementCounter.mockImplementation(async (k: string) =>
          k === 'auth:2fa-failures:user-1' ? 1 : 11,
        );

        await expect(
          service.completeTwoFactorLogin('t', '123456', { ip: '1.1.1.1' }),
        ).rejects.toMatchObject({ status: 429 });
        expect(twoFactorService.verifyCode).not.toHaveBeenCalled();
      });

      it('bloqueia com 429 qualquer IP quando o teto por conta (50) estoura', async () => {
        redis.incrementCounter.mockImplementation(async (k: string) =>
          k === 'auth:2fa-failures:user-1' ? 51 : 1,
        );

        await expect(
          service.completeTwoFactorLogin('t', '123456', { ip: '9.9.9.9' }),
        ).rejects.toMatchObject({ status: 429 });
        expect(twoFactorService.verifyCode).not.toHaveBeenCalled();
      });

      it('IP atacante bloqueado não impede a vítima, em outro IP, de entrar', async () => {
        statefulCounters();
        twoFactorService.verifyCode.mockImplementation(
          async (_u: string, code: string) => code === '123456',
        );
        prisma.user.findUnique.mockResolvedValue(verifiedUser());
        const attacker = { ip: '6.6.6.6' };

        for (let i = 0; i < 10; i++) {
          await expect(service.completeTwoFactorLogin('t', '000000', attacker)).rejects.toThrow(
            UnauthorizedException,
          );
        }
        await expect(service.completeTwoFactorLogin('t', '000000', attacker)).rejects.toMatchObject(
          {
            status: 429,
          },
        );

        const result = await service.completeTwoFactorLogin('t', '123456', { ip: '2.2.2.2' });
        expect('access_token' in result).toBe(true);
      });

      it('rajada paralela de códigos errados não confere mais do que o limite', async () => {
        statefulCounters();
        twoFactorService.verifyCode.mockResolvedValue(false);

        const results = await Promise.allSettled(
          Array.from({ length: 30 }, () =>
            service.completeTwoFactorLogin('t', '000000', { ip: '6.6.6.6' }),
          ),
        );

        expect(twoFactorService.verifyCode).toHaveBeenCalledTimes(10);
        expect(
          results.filter((r) => r.status === 'rejected' && r.reason.status === 429),
        ).toHaveLength(20);
      });

      it('sucesso zera os dois contadores', async () => {
        const counts = statefulCounters();
        twoFactorService.verifyCode.mockResolvedValue(true);
        prisma.user.findUnique.mockResolvedValue(verifiedUser());

        await service.completeTwoFactorLogin('t', '123456', { ip: '2.2.2.2' });

        expect(counts.size).toBe(0);
      });

      it('token antigo, sem jti, vale até expirar (não toca no Redis de consumo)', async () => {
        twoFactorService.verifyCode.mockResolvedValue(true);
        prisma.user.findUnique.mockResolvedValue(verifiedUser());

        const result = await service.completeTwoFactorLogin('t', '123456');

        expect('access_token' in result).toBe(true);
        expect(redis.claimOnce).not.toHaveBeenCalledWith(
          expect.stringContaining('auth:2fa-jti:'),
          expect.anything(),
        );
      });
    });
  });

  describe('register', () => {
    it('e-mail já cadastrado responde igual ao novo, avisa a conta e não cria usuário nem sessão', async () => {
      prisma.user.findUnique.mockResolvedValue({ id: 'existing-user' });
      mailService.sendAccountExistsEmail.mockResolvedValue(undefined);

      const result = await service.register({
        email: 'dup@example.com',
        password: 'secret1',
        name: 'Dup',
      });

      expect(result).toEqual({ message: expect.any(String) });
      expect(prisma.user.create).not.toHaveBeenCalled();
      expect(prisma.session.create).not.toHaveBeenCalled();
      expect(mailService.sendAccountExistsEmail).toHaveBeenCalledWith(
        'dup@example.com',
        expect.stringContaining('/forgot-password'),
      );
    });

    it('e-mail novo: mesma resposta, sem sessão e com o link de verificação enviado', async () => {
      prisma.user.findUnique.mockResolvedValue(null);
      prisma.user.create.mockResolvedValue({
        id: 'new-user',
        email: 'n@example.com',
        profile: null,
      });
      prisma.auditLog.create.mockResolvedValue({});
      mailService.sendEmailVerificationEmail.mockResolvedValue(undefined);

      const novo = await service.register({
        email: 'n@example.com',
        password: 'secret1',
        name: 'N',
      });
      prisma.user.findUnique.mockResolvedValue({ id: 'x' });
      const existente = await service.register({
        email: 'e@example.com',
        password: 'secret1',
        name: 'E',
      });

      expect(novo).toEqual(existente);
      expect(novo).not.toHaveProperty('access_token');
      expect(prisma.session.create).not.toHaveBeenCalled();
      expect(prisma.user.create.mock.calls[0][0].data).not.toHaveProperty('emailVerifiedAt');
      expect(mailService.sendEmailVerificationEmail).toHaveBeenCalledWith(
        'n@example.com',
        expect.stringContaining('/verify-email?token='),
      );
    });

    it('corrida no mesmo e-mail (P2002) responde como já existente, nunca 500', async () => {
      prisma.user.findUnique.mockResolvedValue(null);
      prisma.user.create.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('dup', { code: 'P2002', clientVersion: 'x' }),
      );
      mailService.sendAccountExistsEmail.mockResolvedValue(undefined);

      await expect(
        service.register({ email: 'r@example.com', password: 'secret1', name: 'R' }),
      ).resolves.toEqual({ message: expect.any(String) });
    });

    describe('indicação (ref)', () => {
      const register = (ref?: string) =>
        service.register({ email: 'new@example.com', password: 'secret1', name: 'New', ref });

      beforeEach(() => {
        prisma.user.findUnique.mockResolvedValue(null);
        prisma.user.create.mockResolvedValue({
          id: 'new-user',
          email: 'new@example.com',
          profile: null,
        });
        prisma.session.create.mockResolvedValue({});
        prisma.auditLog.create.mockResolvedValue({});
        mailService.sendEmailVerificationEmail.mockResolvedValue(undefined);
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
          await expect(register('ABCDEFGH')).resolves.toHaveProperty('message');
          expect(prisma.referralSignup.create).not.toHaveBeenCalled();
        },
      );

      it('falha ao gravar a indicação não quebra o cadastro', async () => {
        prisma.referralCode.findUnique.mockRejectedValue(new Error('db'));
        await expect(register('ABCDEFGH')).resolves.toHaveProperty('message');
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
      ).resolves.toEqual({ requiresEmailVerification: true });

      expect(prisma.user.create).toHaveBeenCalled();
      expect(prisma.referralCode.findUnique).not.toHaveBeenCalled();
      expect(prisma.referralSignup.create).not.toHaveBeenCalled();
    });
  });

  describe('verificação de e-mail (#76)', () => {
    const unverified = async () => ({
      id: 'user-1',
      email: 'user@example.com',
      password: await hashPassword('senha-correta'),
      emailVerifiedAt: null,
      twoFactorEnabled: false,
      profile: null,
    });

    it('senha correta com e-mail não verificado não abre sessão e reenvia o link', async () => {
      prisma.user.findUnique.mockResolvedValue(await unverified());
      mailService.sendEmailVerificationEmail.mockResolvedValue(undefined);

      const result = await service.login({ email: 'user@example.com', password: 'senha-correta' });

      expect(result).toEqual({ requiresEmailVerification: true });
      expect(prisma.session.create).not.toHaveBeenCalled();
      expect(redis.claimOnce).toHaveBeenCalledWith('auth:verify-resend:user-1', 300);
      expect(mailService.sendEmailVerificationEmail).toHaveBeenCalledWith(
        'user@example.com',
        expect.stringContaining('/verify-email?token='),
      );
    });

    it('dentro da janela de 5 min não reenvia o e-mail, mas continua barrando', async () => {
      prisma.user.findUnique.mockResolvedValue(await unverified());
      redis.claimOnce.mockResolvedValue(false);

      const result = await service.login({ email: 'user@example.com', password: 'senha-correta' });

      expect(result).toEqual({ requiresEmailVerification: true });
      expect(mailService.sendEmailVerificationEmail).not.toHaveBeenCalled();
    });

    it('senha errada não revela se a conta está verificada', async () => {
      prisma.user.findUnique.mockResolvedValue(await unverified());

      await expect(
        service.login({ email: 'user@example.com', password: 'errada' }),
      ).rejects.toThrow(UnauthorizedException);
      expect(mailService.sendEmailVerificationEmail).not.toHaveBeenCalled();
    });

    describe('verifyEmail', () => {
      const claims = { sub: 'user-1', email: 'user@example.com', purpose: 'email-verify' };

      it('preenche emailVerifiedAt, atribui o plano FREE e não abre sessão', async () => {
        jwtService.verify.mockReturnValue(claims);
        prisma.user.findUnique.mockResolvedValue({
          id: 'user-1',
          email: 'user@example.com',
          emailVerifiedAt: null,
          subscription: null,
        });

        await service.verifyEmail('tok');

        expect(prisma.user.update).toHaveBeenCalledWith({
          where: { id: 'user-1' },
          data: { emailVerifiedAt: expect.any(Date) },
        });
        expect(assignFreePlan).toHaveBeenCalledWith('user-1');
        expect(prisma.session.create).not.toHaveBeenCalled();
      });

      it('é idempotente: link repetido não regrava nem reatribui plano', async () => {
        jwtService.verify.mockReturnValue(claims);
        prisma.user.findUnique.mockResolvedValue({
          id: 'user-1',
          email: 'user@example.com',
          emailVerifiedAt: new Date(),
          subscription: { id: 'sub-1' },
        });

        await expect(service.verifyEmail('tok')).resolves.toHaveProperty('message');
        expect(prisma.user.update).not.toHaveBeenCalled();
        expect(assignFreePlan).not.toHaveBeenCalled();
      });

      it.each([
        [
          'token inválido ou expirado',
          () =>
            jwtService.verify.mockImplementation(() => {
              throw new Error('exp');
            }),
        ],
        [
          'token de outro propósito (2FA)',
          () => jwtService.verify.mockReturnValue({ ...claims, purpose: '2fa-pending' }),
        ],
        [
          'usuário inexistente',
          () => {
            jwtService.verify.mockReturnValue(claims);
            prisma.user.findUnique.mockResolvedValue(null);
          },
        ],
        [
          'e-mail do token diferente do atual da conta',
          () => {
            jwtService.verify.mockReturnValue(claims);
            prisma.user.findUnique.mockResolvedValue({
              id: 'user-1',
              email: 'outro@example.com',
              emailVerifiedAt: null,
              subscription: null,
            });
          },
        ],
      ])('recusa com a mesma mensagem: %s', async (_nome, arrange) => {
        arrange();

        await expect(service.verifyEmail('tok')).rejects.toThrow('Link inválido ou expirado');
        expect(prisma.user.update).not.toHaveBeenCalled();
        expect(assignFreePlan).not.toHaveBeenCalled();
      });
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
        emailVerifiedAt: new Date(),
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
        emailVerifiedAt: new Date(),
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
        emailVerifiedAt: new Date(),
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
