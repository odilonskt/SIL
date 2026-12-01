import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { AuthService } from './auth.service';

const GENERIC_MESSAGE =
  'Se o e-mail existir em nossa base, enviaremos instruções de redefinição de senha.';

const flush = () => new Promise((resolve) => setImmediate(resolve));
const never = () => new Promise<never>(() => undefined);

describe('AuthService.forgotPassword (timing, issue #95)', () => {
  let service: AuthService;
  let prisma: {
    user: { findUnique: jest.Mock };
    passwordResetToken: { deleteMany: jest.Mock; create: jest.Mock };
    auditLog: { create: jest.Mock };
    $transaction: jest.Mock;
  };
  let mail: { sendPasswordResetEmail: jest.Mock };
  let loggerError: jest.SpyInstance;

  beforeEach(() => {
    prisma = {
      user: { findUnique: jest.fn() },
      passwordResetToken: { deleteMany: jest.fn(), create: jest.fn() },
      auditLog: { create: jest.fn().mockResolvedValue({}) },
      $transaction: jest.fn().mockResolvedValue([]),
    };
    mail = { sendPasswordResetEmail: jest.fn().mockResolvedValue(undefined) };
    loggerError = jest.spyOn(Logger.prototype, 'error').mockImplementation();
    service = new AuthService(
      prisma as never,
      {} as JwtService,
      { get: jest.fn().mockReturnValue('http://front.test') } as unknown as ConfigService,
      mail as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    );
  });

  afterEach(() => jest.restoreAllMocks());

  const activeUser = { id: 'u1', email: 'a@x.com', isActive: true };

  it('conta existente: resolve sem esperar transação do token nem envio (ambos pendentes)', async () => {
    prisma.user.findUnique.mockResolvedValue(activeUser);
    prisma.$transaction.mockReturnValue(never());
    mail.sendPasswordResetEmail.mockReturnValue(never());

    await expect(service.forgotPassword({ email: 'a@x.com' })).resolves.toEqual({
      message: GENERIC_MESSAGE,
    });
  });

  it('conta existente: com o mail pendente, a resposta ainda não depende dele', async () => {
    prisma.user.findUnique.mockResolvedValue(activeUser);
    mail.sendPasswordResetEmail.mockReturnValue(never());
    prisma.auditLog.create.mockReturnValue(never());

    await expect(service.forgotPassword({ email: 'a@x.com' })).resolves.toEqual({
      message: GENERIC_MESSAGE,
    });
    await flush();
    expect(mail.sendPasswordResetEmail).toHaveBeenCalledTimes(1);
  });

  it('existente e inexistente devolvem exatamente a mesma resposta', async () => {
    prisma.user.findUnique.mockResolvedValueOnce(activeUser).mockResolvedValueOnce(null);

    const existing = await service.forgotPassword({ email: 'a@x.com' });
    const missing = await service.forgotPassword({ email: 'nao@x.com' });

    expect(existing).toEqual(missing);
  });

  it('caminho feliz em segundo plano: token só como hash, e-mail com link, auditoria', async () => {
    prisma.user.findUnique.mockResolvedValue(activeUser);

    await service.forgotPassword({ email: 'a@x.com' }, { ip: '1.1.1.1' });
    await flush();

    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    const createArg = prisma.passwordResetToken.create.mock.calls[0][0];
    expect(createArg.data.userId).toBe('u1');
    expect(createArg.data.tokenHash).toMatch(/^[0-9a-f]{64}$/);

    const [to, url] = mail.sendPasswordResetEmail.mock.calls[0];
    expect(to).toBe('a@x.com');
    expect(url).toMatch(/^http:\/\/front\.test\/reset-password\?token=[0-9a-f]{64}$/);
    expect(url).not.toContain(createArg.data.tokenHash);
    expect(prisma.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ action: 'PASSWORD_RESET_REQUESTED' }),
      }),
    );
  });

  it('conta inexistente: sem token, sem e-mail, sem auditoria', async () => {
    prisma.user.findUnique.mockResolvedValue(null);

    await service.forgotPassword({ email: 'nao@x.com' });
    await flush();

    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(mail.sendPasswordResetEmail).not.toHaveBeenCalled();
    expect(prisma.auditLog.create).not.toHaveBeenCalled();
  });

  it('conta inativa: tratada como inexistente', async () => {
    prisma.user.findUnique.mockResolvedValue({ ...activeUser, isActive: false });

    await expect(service.forgotPassword({ email: 'a@x.com' })).resolves.toEqual({
      message: GENERIC_MESSAGE,
    });
    await flush();

    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(mail.sendPasswordResetEmail).not.toHaveBeenCalled();
  });

  it('falha ao gravar o token: mesma resposta, sem e-mail, só log', async () => {
    prisma.user.findUnique.mockResolvedValue(activeUser);
    prisma.$transaction.mockRejectedValue(new Error('db down'));

    await expect(service.forgotPassword({ email: 'a@x.com' })).resolves.toEqual({
      message: GENERIC_MESSAGE,
    });
    await flush();

    expect(mail.sendPasswordResetEmail).not.toHaveBeenCalled();
    expect(loggerError).toHaveBeenCalled();
  });

  it('falha no envio ou na auditoria: mesma resposta, só log', async () => {
    prisma.user.findUnique.mockResolvedValue(activeUser);
    mail.sendPasswordResetEmail.mockRejectedValue(new Error('smtp'));
    prisma.auditLog.create.mockRejectedValue(new Error('audit'));

    await expect(service.forgotPassword({ email: 'a@x.com' })).resolves.toEqual({
      message: GENERIC_MESSAGE,
    });
    await flush();

    expect(loggerError).toHaveBeenCalled();
  });
});
