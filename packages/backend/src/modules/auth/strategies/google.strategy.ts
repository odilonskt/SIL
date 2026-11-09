import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { Profile, Strategy } from 'passport-google-oauth20';
import { OAuthDoneCallback, OAuthProfile } from './oauth-profile.interface';
import { OAuthStateStore } from './oauth-state.store';

@Injectable()
export class GoogleStrategy extends PassportStrategy(Strategy, 'google') {
  constructor(configService: ConfigService) {
    super({
      clientID: configService.get('GOOGLE_CLIENT_ID') || 'not-configured',
      clientSecret: configService.get('GOOGLE_CLIENT_SECRET') || 'not-configured',
      callbackURL:
        configService.get('GOOGLE_CALLBACK_URL') ||
        'http://localhost:3001/api/v1/auth/google/callback',
      scope: ['email', 'profile'],
      // PKCE (S256) + state em cookie httpOnly amarrado ao navegador que
      // iniciou o fluxo — sem isto, nada impede login CSRF (ver
      // design.md Decisão 3 e proposal.md, falha 3).
      pkce: true,
      store: new OAuthStateStore({
        provider: 'google',
        pkce: true,
        secure: configService.get('NODE_ENV') === 'production',
      }) as never,
    });
  }

  async validate(
    _accessToken: string,
    _refreshToken: string,
    profile: Profile,
    done: OAuthDoneCallback,
  ) {
    const oauthProfile: OAuthProfile = {
      provider: 'GOOGLE',
      providerAccountId: profile.id,
      email: profile.emails?.[0]?.value,
      name: profile.displayName,
      // O endpoint de userinfo do Google (ver userProfile() do
      // passport-google-oauth20) já expõe `verified` por e-mail a partir do
      // `email_verified` da conta Google — é a única das três strategies
      // que traz essa afirmação.
      emailVerified: profile.emails?.[0]?.verified === true,
    };
    done(null, oauthProfile);
  }
}
