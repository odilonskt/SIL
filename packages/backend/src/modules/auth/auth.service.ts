import {
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';

import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../shared/prisma/prisma.service';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { OAuthProfile } from './strategies/oauth-profile.interface';
import { hashPassword, isLegacyHash, verifyPassword } from './utils/password.util';

@Injectable()
export class AuthService {
  constructor(
    private prisma: PrismaService,
    private jwtService: JwtService,
    private configService: ConfigService,
  ) {}

  async login(loginDto: LoginDto) {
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

    const token = this.generateToken(user);
    return {
      user: this.sanitizeUser(user),
      access_token: token,
    };
  }

  async register(registerDto: RegisterDto) {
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

    const token = this.generateToken(user);
    return {
      user: this.sanitizeUser(user),
      access_token: token,
    };
  }

  async oauthLogin(profile: OAuthProfile) {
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

    if (!userId) {
      const existingUser = await this.prisma.user.findUnique({
        where: { email: profile.email },
        select: { id: true },
      });

      userId = existingUser
        ? existingUser.id
        : (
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

    const token = this.generateToken(user);
    return {
      user: this.sanitizeUser(user),
      access_token: token,
    };
  }

  async logout(res: any) {
    res.clearCookie('access_token', {
      httpOnly: true,
      secure: this.configService.get('NODE_ENV') === 'production',
      sameSite: 'strict',
    });

    return { message: 'Logout realizado com sucesso' };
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

  private generateToken(user: any) {
    const payload = {
      email: user.email,
      sub: user.id,
      role: user.role,
      name: user.name,
    };
    return this.jwtService.sign(payload, {
      expiresIn: '7d',
      secret: this.configService.get('JWT_SECRET'),
    });
  }

  private sanitizeUser(user: any) {
    const { password, ...userWithoutPassword } = user;
    return userWithoutPassword;
  }
}
