import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { createHash, randomBytes } from 'crypto';

import { ConfigService } from '@nestjs/config';
import { MailService } from '../shared/mail/mail.service';
import { PrismaService } from '../shared/prisma/prisma.service';
import { ChangePasswordDto } from './dto/change-password.dto';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { OAuthProfile } from './strategies/oauth-profile.interface';
import { hashPassword, isLegacyHash, verifyPassword } from './utils/password.util';

export interface RequestMeta {
  ip?: string;
  userAgent?: string;
}

const PASSWORD_RESET_TOKEN_TTL_MS = 30 * 60 * 1000;
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private prisma: PrismaService,
    private jwtService: JwtService,
    private configService: ConfigService,
    private mailService: MailService,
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

    await this.logAuthEvent('LOGIN', user.id, meta);

    const token = await this.issueSession(user);
    return {
      user: this.sanitizeUser(user),
      access_token: token,
    };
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

    await this.logAuthEvent('USER_CREATED', user.id, meta);

    const token = await this.issueSession(user);
    return {
      user: this.sanitizeUser(user),
      access_token: token,
    };
  }

  async oauthLogin(profile: OAuthProfile, meta: RequestMeta = {}) {
    if (!profile.email) {
      throw new UnauthorizedException(
        'Não foi possível obter o e-mail da conta do provedor',
      );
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

    await this.logAuthEvent(
      isNewUser ? 'USER_CREATED' : 'LOGIN',
      userId,
      meta,
    );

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

  async updateProfile(userId: string, data: any) {
    const profile = await this.prisma.userProfile.upsert({
      where: { userId },
      update: {
        bio: data.bio,
        phone: data.phone,
        website: data.website,
        imageUrl: data.imageUrl,
      },
      create: {
        userId,
        bio: data.bio,
        phone: data.phone,
        website: data.website,
        imageUrl: data.imageUrl,
      },
    });
    return profile;
  }

  async forgotPassword(dto: ForgotPasswordDto, meta: RequestMeta = {}) {
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email },
      select: { id: true, email: true, isActive: true },
    });

    // Sempre retorna a mesma mensagem genérica, exista ou não o usuário,
    // pra não permitir enumerar e-mails cadastrados.
    if (user && user.isActive) {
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
        // Não deixa uma falha transitória no envio derrubar a resposta genérica
        // (evitaria vazar, por diferença de status HTTP, se o e-mail existe).
        this.logger.error(`Falha ao enviar e-mail de redefinição de senha: ${err}`);
      }
      await this.logAuthEvent('PASSWORD_RESET_REQUESTED', user.id, meta);
    }

    return {
      message: 'Se o e-mail existir em nossa base, enviaremos instruções de redefinição de senha.',
    };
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
      throw new BadRequestException(
        'Esta conta não tem senha definida (login via provedor OAuth)',
      );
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
    const payload = {
      email: user.email,
      sub: user.id,
      role: user.role,
      name: user.name,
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
    const { password, ...userWithoutPassword } = user;
    return userWithoutPassword;
  }

  private async logAuthEvent(
    action:
      | 'LOGIN'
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
}
