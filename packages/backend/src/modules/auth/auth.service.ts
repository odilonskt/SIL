import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { createHash, randomBytes, randomUUID } from 'crypto';

import { ConfigService } from '@nestjs/config';
import { User, UserProfile } from '../../../generated/prisma/client';
import { MailService } from '../shared/mail/mail.service';
import { PlanAccessService } from '../shared/plan-access/plan-access.service';
import { PrismaService } from '../shared/prisma/prisma.service';
import { AvatarStorageService } from './avatar-storage.service';
import { ChangePasswordDto } from './dto/change-password.dto';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { TwoFactorService } from './two-factor.service';
import { OAuthProfile } from './strategies/oauth-profile.interface';
import { AllowedImageType } from './utils/image-signature.util';
import { hashPassword, isLegacyHash, verifyPassword } from './utils/password.util';

export interface RequestMeta {
  ip?: string;
  userAgent?: string;
}

const PASSWORD_RESET_TOKEN_TTL_MS = 30 * 60 * 1000;
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const TWO_FACTOR_PENDING_TTL = '5m';

type UserWithProfile = User & { profile: UserProfile | null };

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private prisma: PrismaService,
    private jwtService: JwtService,
    private configService: ConfigService,
    private mailService: MailService,
    private planAccess: PlanAccessService,
    private twoFactorService: TwoFactorService,
    private avatarStorage: AvatarStorageService,
  ) {}

  async login(loginDto: LoginDto, meta: RequestMeta = {}) {
    const { email, password } = loginDto;

    const user = await this.prisma.user.findUnique({
      where: { email },
      include: { profile: true },
    });

    if (!user || !user.password) {
      throw new UnauthorizedException('Credenciais inválidas');
    }

    const passwordMatch = await verifyPassword(user.password, password);
    if (!passwordMatch) {
      throw new UnauthorizedException('Credenciais inválidas');
    }

    if (isLegacyHash(user.password)) {
      const upgradedHash = await hashPassword(password);
      await this.prisma.user.update({
        where: { id: user.id },
        data: { password: upgradedHash },
      });
    }

    if (user.twoFactorEnabled) {
      // Ainda não emite sessão nenhuma — só um token de curta duração que só
      // serve pra provar, no passo seguinte, que a senha já foi conferida.
      const pendingToken = this.jwtService.sign(
        { sub: user.id, purpose: '2fa-pending' },
        { expiresIn: TWO_FACTOR_PENDING_TTL, secret: this.configService.get('JWT_SECRET') },
      );
      return { requires2FA: true, pendingToken };
    }

    return this.finishLogin(user, meta);
  }

  async completeTwoFactorLogin(pendingToken: string, code: string, meta: RequestMeta = {}) {
    let payload: { sub: string; purpose: string };
    try {
      payload = this.jwtService.verify(pendingToken, {
        secret: this.configService.get('JWT_SECRET'),
      });
    } catch {
      throw new UnauthorizedException('Sessão de verificação expirada, faça login novamente');
    }

    if (payload.purpose !== '2fa-pending') {
      throw new UnauthorizedException('Token de verificação inválido');
    }

    const isValidCode = await this.twoFactorService.verifyCode(payload.sub, code);
    if (!isValidCode) {
      throw new UnauthorizedException('Código de verificação inválido');
    }

    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      include: { profile: true },
    });
    if (!user) {
      throw new UnauthorizedException('Usuário não encontrado');
    }

    return this.finishLogin(user, meta);
  }

  private async finishLogin(user: UserWithProfile, meta: RequestMeta) {
    // Verifica ANTES de logar este login — senão o próprio registro que
    // estamos prestes a criar apareceria como "já visto" na consulta.
    const isNewDevice = await this.isNewDeviceOrIp(user.id, meta);

    await this.logAuthEvent('LOGIN', user.id, meta);

    if (isNewDevice) {
      await this.logAuthEvent('NEW_DEVICE_LOGIN', user.id, meta);
      try {
        await this.mailService.sendNewDeviceLoginEmail(user.email, meta);
      } catch (err) {
        // Falha no envio não pode impedir o login — só fica no log.
        this.logger.error(`Falha ao enviar e-mail de novo dispositivo: ${err}`);
      }
    }

    const token = await this.issueSession(user);
    return {
      user: this.sanitizeUser(user),
      access_token: token,
    };
  }

  async disableTwoFactor(userId: string, password: string): Promise<{ message: string }> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { password: true },
    });

    if (!user?.password || !(await verifyPassword(user.password, password))) {
      throw new UnauthorizedException('Senha incorreta');
    }

    await this.twoFactorService.disable(userId);
    return { message: '2FA desativado com sucesso' };
  }

  async register(registerDto: RegisterDto, meta: RequestMeta = {}) {
    const { email, password, name } = registerDto;

    const existingUser = await this.prisma.user.findUnique({
      where: { email },
    });

    if (existingUser) {
      throw new ConflictException('Usuário já existe');
    }

    const hashedPassword = await hashPassword(password);
    const user = await this.prisma.user.create({
      data: {
        email,
        password: hashedPassword,
        name,
        role: 'USER',
        profile: {
          create: {},
        },
      },
      include: { profile: true },
    });

    await this.planAccess.assignFreePlan(user.id);
    await this.logAuthEvent('USER_CREATED', user.id, meta);
    await this.recordReferralSignup(user.id, registerDto.ref);

    const token = await this.issueSession(user);
    return {
      user: this.sanitizeUser(user),
      access_token: token,
    };
  }

  // Indicação nunca quebra nem revela nada no cadastro: ref inexistente,
  // inativo ou auto-indicação são ignorados em silêncio.
  private async recordReferralSignup(userId: string, ref?: string) {
    if (!ref) {
      return;
    }
    try {
      const code = await this.prisma.referralCode.findUnique({
        where: { code: ref },
        select: { id: true, userId: true, active: true },
      });
      if (!code || !code.active || code.userId === userId) {
        return;
      }
      await this.prisma.referralSignup.create({
        data: { referredUserId: userId, referralCodeId: code.id },
      });
    } catch (error) {
      this.logger.warn(`Falha ao registrar indicação: ${(error as Error).message}`);
    }
  }

  async oauthLogin(profile: OAuthProfile, meta: RequestMeta = {}) {
    if (!profile.email) {
      throw new UnauthorizedException('Não foi possível obter o e-mail da conta do provedor');
    }

    const existingAccount = await this.prisma.oAuthAccount.findUnique({
      where: {
        provider_providerAccountId: {
          provider: profile.provider,
          providerAccountId: profile.providerAccountId,
        },
      },
      select: { userId: true },
    });

    let userId = existingAccount?.userId;
    let isNewUser = false;

    if (!userId) {
      const existingUser = await this.prisma.user.findUnique({
        where: { email: profile.email },
        select: { id: true },
      });

      if (existingUser) {
        userId = existingUser.id;
      } else {
        userId = (
          await this.prisma.user.create({
            data: {
              email: profile.email,
              name: profile.name ?? profile.email,
              role: 'USER',
              profile: { create: {} },
            },
            select: { id: true },
          })
        ).id;
        isNewUser = true;
      }

      await this.prisma.oAuthAccount.create({
        data: {
          provider: profile.provider,
          providerAccountId: profile.providerAccountId,
          userId,
        },
      });
    }

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { profile: true },
    });

    if (isNewUser) {
      await this.planAccess.assignFreePlan(userId);
    }

    await this.logAuthEvent(isNewUser ? 'USER_CREATED' : 'LOGIN', userId, meta);

    const token = await this.issueSession(user);
    return {
      user: this.sanitizeUser(user),
      access_token: token,
    };
  }

  async logout(res: any, currentToken?: string) {
    res.clearCookie('access_token', {
      httpOnly: true,
      secure: this.configService.get('NODE_ENV') === 'production',
      sameSite: 'strict',
    });

    if (currentToken) {
      await this.prisma.session.deleteMany({
        where: { token: this.hashToken(currentToken) },
      });
    }

    return { message: 'Logout realizado com sucesso' };
  }

  // Uma sessão só é válida se, além de a assinatura/expiração do JWT
  // baterem, existir uma linha correspondente em Session — é essa linha
  // que permite revogar um token já emitido (logout, troca de senha,
  // desativação de conta) antes da expiração natural dele.
  async isSessionActive(rawToken: string): Promise<boolean> {
    const session = await this.prisma.session.findFirst({
      where: { token: this.hashToken(rawToken), expiresAt: { gt: new Date() } },
      select: { id: true },
    });
    return !!session;
  }

  private hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  async validateUser(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        profile: true,
        _count: {
          select: {
            feedbacks: true,
            likes: true,
          },
        },
      },
    });
    if (!user) {
      throw new UnauthorizedException('Usuário não encontrado');
    }

    return this.sanitizeUser(user);
  }

  async updateProfile(userId: string, data: UpdateProfileDto) {
    const profile = await this.prisma.userProfile.upsert({
      where: { userId },
      update: {
        bio: data.bio,
        phone: data.phone,
        website: data.website,
      },
      create: {
        userId,
        bio: data.bio,
        phone: data.phone,
        website: data.website,
      },
    });
    return profile;
  }

  async updateAvatar(userId: string, buffer: Buffer, type: AllowedImageType) {
    const existing = await this.prisma.userProfile.findUnique({
      where: { userId },
      select: { imageUrl: true },
    });

    const imageUrl = await this.avatarStorage.save(buffer, type);

    const profile = await this.prisma.userProfile.upsert({
      where: { userId },
      update: { imageUrl },
      create: { userId, imageUrl },
    });

    await this.avatarStorage.delete(existing?.imageUrl);
    return profile;
  }

  async removeAvatar(userId: string) {
    const existing = await this.prisma.userProfile.findUnique({
      where: { userId },
      select: { imageUrl: true },
    });

    const profile = await this.prisma.userProfile.upsert({
      where: { userId },
      update: { imageUrl: null },
      create: { userId, imageUrl: null },
    });

    await this.avatarStorage.delete(existing?.imageUrl);
    return profile;
  }

  async forgotPassword(dto: ForgotPasswordDto, meta: RequestMeta = {}) {
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email },
      select: { id: true, email: true, isActive: true },
    });

    // Sempre retorna a mesma mensagem genérica, exista ou não o usuário,
    // pra não permitir enumerar e-mails cadastrados. O trabalho do caminho
    // "existe" (token, e-mail, auditoria) roda sem `await`: se a resposta o
    // esperasse, a latência revelaria se a conta existe. O e-mail sai pela fila
    // `email-outbound` (com retry); falha aqui só é logada.
    if (user && user.isActive) {
      void this.issuePasswordResetInBackground(user, meta);
    }

    return {
      message: 'Se o e-mail existir em nossa base, enviaremos instruções de redefinição de senha.',
    };
  }

  private async issuePasswordResetInBackground(
    user: { id: string; email: string },
    meta: RequestMeta,
  ): Promise<void> {
    try {
      const rawToken = randomBytes(32).toString('hex');
      const expiresAt = new Date(Date.now() + PASSWORD_RESET_TOKEN_TTL_MS);

      await this.prisma.$transaction([
        this.prisma.passwordResetToken.deleteMany({ where: { userId: user.id } }),
        this.prisma.passwordResetToken.create({
          data: { userId: user.id, tokenHash: this.hashResetToken(rawToken), expiresAt },
        }),
      ]);

      const frontendUrl = this.configService.get<string>('FRONTEND_URL') || 'http://localhost:3000';
      try {
        await this.mailService.sendPasswordResetEmail(
          user.email,
          `${frontendUrl}/reset-password?token=${rawToken}`,
        );
      } catch (err) {
        this.logger.error(`Falha ao enviar e-mail de redefinição de senha: ${err}`);
      }
      await this.logAuthEvent('PASSWORD_RESET_REQUESTED', user.id, meta);
    } catch (err) {
      this.logger.error(`Falha ao processar pedido de redefinição de senha: ${err}`);
    }
  }

  async resetPassword(dto: ResetPasswordDto, meta: RequestMeta = {}) {
    const resetToken = await this.prisma.passwordResetToken.findUnique({
      where: { tokenHash: this.hashResetToken(dto.token) },
      select: { id: true, userId: true, expiresAt: true, usedAt: true },
    });

    if (!resetToken || resetToken.usedAt || resetToken.expiresAt < new Date()) {
      throw new BadRequestException('Token inválido ou expirado');
    }

    const hashedPassword = await hashPassword(dto.password);

    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: resetToken.userId },
        data: { password: hashedPassword },
      }),
      this.prisma.passwordResetToken.update({
        where: { id: resetToken.id },
        data: { usedAt: new Date() },
      }),
      this.prisma.passwordResetToken.deleteMany({
        where: { userId: resetToken.userId, id: { not: resetToken.id } },
      }),
      this.prisma.session.deleteMany({ where: { userId: resetToken.userId } }),
    ]);

    await this.logAuthEvent('PASSWORD_RESET_COMPLETED', resetToken.userId, meta);

    return { message: 'Senha redefinida com sucesso.' };
  }

  private hashResetToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  async changePassword(
    userId: string,
    dto: ChangePasswordDto,
    meta: RequestMeta = {},
    currentToken?: string,
  ) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true, password: true },
    });

    if (!user || !user.password) {
      throw new BadRequestException('Esta conta não tem senha definida (login via provedor OAuth)');
    }

    const passwordMatch = await verifyPassword(user.password, dto.currentPassword);
    if (!passwordMatch) {
      throw new UnauthorizedException('Senha atual incorreta');
    }

    const hashedPassword = await hashPassword(dto.newPassword);
    await this.prisma.user.update({
      where: { id: userId },
      data: { password: hashedPassword },
    });
    // Derruba qualquer outra sessão ativa (ex.: um token vazado) sem
    // deslogar quem acabou de trocar a senha nesta mesma sessão.
    await this.prisma.session.deleteMany({
      where: {
        userId,
        ...(currentToken ? { token: { not: this.hashToken(currentToken) } } : {}),
      },
    });

    await this.logAuthEvent('PASSWORD_CHANGED', userId, meta);
    await this.mailService.sendPasswordChangedEmail(user.email);

    return { message: 'Senha alterada com sucesso' };
  }

  private async issueSession(user: any): Promise<string> {
    // `jti` aleatório: sem ele, dois logins do mesmo usuário no mesmo segundo
    // (`iat` tem resolução de segundos) geram o mesmo JWT, e o hash colide no
    // `Session.token @unique`.
    const payload = {
      email: user.email,
      sub: user.id,
      role: user.role,
      name: user.name,
      jti: randomUUID(),
    };
    const token = this.jwtService.sign(payload, {
      expiresIn: '7d',
      secret: this.configService.get('JWT_SECRET'),
    });

    await this.prisma.session.create({
      data: {
        userId: user.id,
        token: this.hashToken(token),
        expiresAt: new Date(Date.now() + SESSION_TTL_MS),
      },
    });

    return token;
  }

  private sanitizeUser(user: any) {
    const { password, twoFactorSecret, ...safeUser } = user;
    return safeUser;
  }

  private async logAuthEvent(
    action:
      | 'LOGIN'
      | 'NEW_DEVICE_LOGIN'
      | 'USER_CREATED'
      | 'PASSWORD_RESET_REQUESTED'
      | 'PASSWORD_RESET_COMPLETED'
      | 'PASSWORD_CHANGED',
    userId: string,
    meta: RequestMeta,
  ) {
    await this.prisma.auditLog.create({
      data: {
        action,
        entity: 'User',
        entityId: userId,
        userId,
        ip: meta.ip,
        userAgent: meta.userAgent,
      },
    });
  }

  // "Novo dispositivo" aqui é heurístico (IP ou user-agent nunca vistos
  // antes pra essa conta em LOGIN/USER_CREATED) — não é fingerprinting de
  // dispositivo de verdade, só um sinal razoável pra avisar o usuário sem
  // guardar dado novo nenhum além do que já é logado em todo login.
  private async isNewDeviceOrIp(userId: string, meta: RequestMeta): Promise<boolean> {
    if (!meta.ip && !meta.userAgent) {
      return false;
    }

    const seenBefore = await this.prisma.auditLog.findFirst({
      where: {
        userId,
        action: { in: ['LOGIN', 'USER_CREATED'] },
        OR: [
          ...(meta.ip ? [{ ip: meta.ip }] : []),
          ...(meta.userAgent ? [{ userAgent: meta.userAgent }] : []),
        ],
      },
      select: { id: true },
    });

    return !seenBefore;
  }
}
