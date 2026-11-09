import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { Strategy } from 'passport-microsoft';
import { OAuthDoneCallback, OAuthProfile } from './oauth-profile.interface';
import { OAuthStateStore } from './oauth-state.store';

interface MicrosoftProfile {
  id: string;
  displayName?: string;
  emails?: { value: string }[];
}

@Injectable()
export class MicrosoftStrategy extends PassportStrategy(Strategy, 'microsoft') {
  constructor(configService: ConfigService) {
    super({
      clientID: configService.get('MICROSOFT_CLIENT_ID') || 'not-configured',
      clientSecret: configService.get('MICROSOFT_CLIENT_SECRET') || 'not-configured',
      callbackURL:
        configService.get('MICROSOFT_CALLBACK_URL') ||
        'http://localhost:3001/api/v1/auth/microsoft/callback',
      scope: ['user.read'],
      // PKCE (S256) + state em cookie httpOnly — mesma proteção contra login
      // CSRF do Google (fix-oauth-account-takeover, design.md Decisão 3).
      pkce: true,
      store: new OAuthStateStore({
        provider: 'microsoft',
        pkce: true,
        secure: configService.get('NODE_ENV') === 'production',
      }) as never,
    });
  }

  async validate(
    _accessToken: string,
    _refreshToken: string,
    profile: MicrosoftProfile,
    done: OAuthDoneCallback,
  ) {
    const oauthProfile: OAuthProfile = {
      provider: 'MICROSOFT',
      providerAccountId: profile.id,
      email: profile.emails?.[0]?.value,
      name: profile.displayName,
      // O Microsoft Graph, do jeito que `passport-microsoft` expõe o
      // perfil aqui (escopo `user.read`), não traz nenhuma afirmação de
      // e-mail verificado — fica sempre false (fix-oauth-account-takeover:
      // nunca vincular por e-mail nesse caso).
      emailVerified: false,
    };
    done(null, oauthProfile);
  }
}
