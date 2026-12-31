import { AuthService } from './auth.service';
import { hashPassword } from './utils/password.util';

// BR-USER-004: conta desativada não entra por caminho nenhum e a sessão dela não vale.
function build() {
  const prisma = {
    user: { findUnique: jest.fn(), update: jest.fn(), create: jest.fn() },
    oAuthAccount: { findUnique: jest.fn().mockResolvedValue({ userId: 'u1' }) },
    passwordResetToken: {
      findUnique: jest.fn(),
      update: jest.fn(),
      deleteMany: jest.fn(),
    },
    session: { create: jest.fn(), findFirst: jest.fn(), deleteMany: jest.fn() },
    oAuthLinkToken: { findUnique: jest.fn() },
    auditLog: { create: jest.fn(), findFirst: jest.fn() },
    $transaction: jest.fn(),
  };
  const jwt = {
    sign: jest.fn().mockReturnValue('jwt'),
    verify: jest.fn().mockReturnValue({ sub: 'u1', purpose: '2fa-pending' }),
  };
  const redis = {
    getCounter: jest.fn().mockResolvedValue(0),
    incrementCounter: jest.fn().mockResolvedValue(1),
    deleteKeys: jest.fn(),
    claimOnce: jest.fn().mockResolvedValue(true),
    release: jest.fn(),
  };
  const twoFactor = { verifyCode: jest.fn().mockResolvedValue(true) };
  const service = new AuthService(
    prisma as never,
    jwt as never,
    { get: () => undefined } as never,
    {} as never,
    {} as never,
    twoFactor as never,
    {} as never,
    redis as never,
  );
  return { prisma, jwt, service };
}

const inactive = {
  id: 'u1',
  email: 'u@example.com',
  name: 'U',
  role: 'ADMIN',
  isActive: false,
  emailVerifiedAt: new Date(),
  twoFactorEnabled: false,
};

describe('AuthService: conta desativada', () => {
  it.each([false, true])(
    'login com a senha certa responde como senha errada (2FA ligado: %s)',
    async (twoFactorEnabled) => {
      const { prisma, jwt, service } = build();
      prisma.user.findUnique.mockResolvedValue({
        ...inactive,
        twoFactorEnabled,
        password: await hashPassword('senha-correta'),
      });

      await expect(
        service.login({ email: inactive.email, password: 'senha-correta' }),
      ).rejects.toMatchObject({ status: 401, message: 'Credenciais inválidas' });
      expect(prisma.session.create).not.toHaveBeenCalled();
      expect(jwt.sign).not.toHaveBeenCalled();
    },
  );

  it('segundo fator de conta desativada não abre sessão', async () => {
    const { prisma, service } = build();
    prisma.user.findUnique.mockResolvedValue(inactive);

    await expect(service.completeTwoFactorLogin('pending', '123456')).rejects.toMatchObject({
      status: 401,
      message: 'Credenciais inválidas',
    });
    expect(prisma.session.create).not.toHaveBeenCalled();
  });

  it('login social com vínculo existente não abre sessão', async () => {
    const { prisma, service } = build();
    prisma.user.findUnique.mockResolvedValue(inactive);

    await expect(
      service.oauthLogin({
        provider: 'google',
        providerAccountId: 'g1',
        email: inactive.email,
        emailVerified: true,
      } as never),
    ).rejects.toMatchObject({ status: 401, message: 'Credenciais inválidas' });
    expect(prisma.session.create).not.toHaveBeenCalled();
    // Nada de "LOGIN" na auditoria de uma conta desativada.
    expect(prisma.auditLog.create).not.toHaveBeenCalled();
  });

  it.each([new Date(), null])(
    'login social sem vínculo não vincula nem manda e-mail (e-mail local comprovado em: %s)',
    async (emailVerifiedAt) => {
      const { prisma, service } = build();
      prisma.oAuthAccount.findUnique.mockResolvedValue(null);
      prisma.user.findUnique.mockResolvedValue({ ...inactive, emailVerifiedAt });

      await expect(
        service.oauthLogin({
          provider: 'google',
          providerAccountId: 'g1',
          email: inactive.email,
          emailVerified: true,
        } as never),
      ).rejects.toMatchObject({ status: 401, message: 'Credenciais inválidas' });
      // O `build` não tem `oAuthAccount.create` nem `oAuthLinkToken.create`: tocar em um deles não daria o 401.
      expect(prisma.auditLog.create).not.toHaveBeenCalled();
    },
  );

  it('link de vínculo emitido antes da desativação não apaga senha nem 2FA', async () => {
    const { prisma, service } = build();
    prisma.oAuthLinkToken.findUnique.mockResolvedValue({
      id: 't1',
      userId: 'u1',
      expiresAt: new Date(Date.now() + 60_000),
      usedAt: null,
      user: { isActive: false },
    });

    await expect(service.confirmOAuthLink('x')).rejects.toMatchObject({ status: 400 });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('conta só com login social é orientada a criar senha para desativar o 2FA', async () => {
    const { prisma, service } = build();
    prisma.user.findUnique.mockResolvedValue({ password: null });

    await expect(service.disableTwoFactor('u1', 'qualquer')).rejects.toThrow('Esqueci minha senha');
  });

  it('link de redefinição emitido antes da desativação não troca a senha', async () => {
    const { prisma, service } = build();
    prisma.passwordResetToken.findUnique.mockResolvedValue({
      id: 't1',
      userId: 'u1',
      expiresAt: new Date(Date.now() + 60_000),
      usedAt: null,
      user: { emailVerifiedAt: new Date(), isActive: false },
    });

    await expect(
      service.resetPassword({ token: 'x', password: 'nova-senha-123' }),
    ).rejects.toMatchObject({ status: 400, message: 'Token inválido ou expirado' });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('a consulta da sessão exige a conta ativa', async () => {
    const { prisma, service } = build();

    await service.isSessionActive('token');

    expect(prisma.session.findFirst.mock.calls[0][0].where.user).toEqual({ isActive: true });
  });
});
