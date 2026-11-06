import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { Profile, Strategy } from 'passport-facebook';
import { OAuthDoneCallback, OAuthProfile } from './oauth-profile.interface';
import { OAuthStateStore } from './oauth-state.store';

@Injectable()
export class FacebookStrategy extends PassportStrategy(Strategy, 'facebook') {
  constructor(configService: ConfigService) {
    super({
      clientID: configService.get('META_APP_ID') || 'not-configured',
      clientSecret: configService.get('META_APP_SECRET') || 'not-configured',
      callbackURL:
        configService.get('META_CALLBACK_URL') || 'http://localhost:3001/api/v1/auth/meta/callback',
      profileFields: ['id', 'displayName', 'emails'],
      scope: ['email'],
      // Só `state` em cookie httpOnly, sem PKCE: não confirmamos na
      // documentação oficial que o fluxo da Meta aceite `code_challenge`
      // (proposal.md sinaliza a limitação em vez de contornar a API).
      store: new OAuthStateStore({
        provider: 'meta',
        pkce: false,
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
      provider: 'META',
      providerAccountId: profile.id,
      email: profile.emails?.[0]?.value,
      name: profile.displayName,
      // O Graph API da Meta, do jeito que `passport-facebook` expõe o
      // perfil aqui (`profileFields: ['id', 'displayName', 'emails']`), não
      // traz nenhuma afirmação de e-mail verificado — fica sempre false
      // (fix-oauth-account-takeover: nunca vincular por e-mail nesse caso).
      emailVerified: false,
    };
    done(null, oauthProfile);
  }
}
