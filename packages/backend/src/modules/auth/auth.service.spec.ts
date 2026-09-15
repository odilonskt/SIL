import { BadRequestException, ConflictException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import { AuthService } from './auth.service';
import { MailService } from '../shared/mail/mail.service';
import { PrismaService } from '../shared/prisma/prisma.service';
import { hashPassword } from './utils/password.util';

type MockFn = jest.Mock;

interface PrismaMock {
  user: { findUnique: MockFn; update: MockFn };
  session: { create: MockFn; findFirst: MockFn; deleteMany: MockFn };
  auditLog: { create: MockFn };
}

describe('AuthService', () => {
  let service: AuthService;
  let prisma: PrismaMock;
  let mailService: { sendPasswordChangedEmail: MockFn };

  beforeEach(async () => {
    prisma = {
      user: { findUnique: jest.fn(), update: jest.fn() },
      session: { create: jest.fn(), findFirst: jest.fn(), deleteMany: jest.fn() },
      auditLog: { create: jest.fn() },
    };
    mailService = { sendPasswordChangedEmail: jest.fn() };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: PrismaService, useValue: prisma },
        { provide: JwtService, useValue: { sign: jest.fn().mockReturnValue('signed.jwt.token') } },
        { provide: ConfigService, useValue: { get: jest.fn().mockReturnValue('test-secret') } },
        { provide: MailService, useValue: mailService },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
    prisma.auditLog.create.mockResolvedValue({});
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

    it('nunca retorna o hash de senha no resultado de um login válido', async () => {
      const passwordHash = await hashPassword('senha-correta');
      prisma.user.findUnique.mockResolvedValue({
        id: 'user-1',
        email: 'user@example.com',
        password: passwordHash,
        role: 'USER',
        name: 'User',
      });

      const result = await service.login({
        email: 'user@example.com',
        password: 'senha-correta',
      });

      expect(result.user).not.toHaveProperty('password');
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
      prisma.user.findUnique.mockResolvedValue({ id: 'user-1', email: 'x@example.com', password: null });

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
  });
});
