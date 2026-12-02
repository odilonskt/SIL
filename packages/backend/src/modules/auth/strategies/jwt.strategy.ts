import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { Request } from 'express';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { AuthService } from '../auth.service';
import { openToken } from '../utils/cookie-token-crypto';

interface JwtPayload {
  sub: string;
  email: string;
  role: string;
  name: string;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    private configService: ConfigService,
    private authService: AuthService,
  ) {
    const cookieKey = configService.get<string>('JWT_COOKIE_ENCRYPTION_KEY');
    const extractToken = (request: Request) => openToken(request?.cookies?.access_token, cookieKey);
    super({
      jwtFromRequest: ExtractJwt.fromExtractors([extractToken]),
      ignoreExpiration: false,
      secretOrKey: configService.get('JWT_SECRET'),
      passReqToCallback: true,
    });
  }

  async validate(request: Request, payload: JwtPayload) {
    const token = openToken(
      request?.cookies?.access_token,
      this.configService.get<string>('JWT_COOKIE_ENCRYPTION_KEY'),
    );
    const isActive = token && (await this.authService.isSessionActive(token));
    if (!isActive) {
      throw new UnauthorizedException('Sessão inválida ou expirada');
    }

    return {
      userId: payload.sub,
      email: payload.email,
      role: payload.role,
      name: payload.name,
    };
  }
}
