import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { CryptoModule } from '../shared/crypto/crypto.module';
import { MailModule } from '../shared/mail/mail.module';
import { PlanAccessModule } from '../shared/plan-access/plan-access.module';
import { PrismaModule } from '../shared/prisma/prisma.module';
import { RedisModule } from '../shared/redis/redis.module';

import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { AvatarStorageService } from './avatar-storage.service';
import { FacebookStrategy } from './strategies/facebook.strategy';
import { GoogleStrategy } from './strategies/google.strategy';
import { JwtStrategy } from './strategies/jwt.strategy';
import { MicrosoftStrategy } from './strategies/microsoft.strategy';
import { TwoFactorService } from './two-factor.service';
import { resolveJwtExpiration } from './utils/jwt-expiration';

@Module({
  imports: [
    PassportModule,
    PrismaModule,
    MailModule,
    PlanAccessModule,
    CryptoModule,
    RedisModule,
    JwtModule.registerAsync({
      imports: [ConfigModule],
      useFactory: async (configService: ConfigService) => ({
        secret: configService.get('JWT_SECRET'),
        signOptions: { expiresIn: resolveJwtExpiration(configService.get('JWT_EXPIRATION')).value },
      }),
      inject: [ConfigService],
    }),
  ],
  controllers: [AuthController],
  providers: [
    AuthService,
    TwoFactorService,
    AvatarStorageService,
    JwtStrategy,
    GoogleStrategy,
    MicrosoftStrategy,
    FacebookStrategy,
  ],
  exports: [AuthService],
})
export class AuthModule {}
