import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { Profile, Strategy } from 'passport-facebook';
import { OAuthDoneCallback, OAuthProfile } from './oauth-profile.interface';

@Injectable()
export class FacebookStrategy extends PassportStrategy(Strategy, 'facebook') {
  constructor(configService: ConfigService) {
    super({
      clientID: configService.get('META_APP_ID') || 'not-configured',
      clientSecret: configService.get('META_APP_SECRET') || 'not-configured',
      callbackURL:
        configService.get('META_CALLBACK_URL') ||
        'http://localhost:3001/api/v1/auth/meta/callback',
      profileFields: ['id', 'displayName', 'emails'],
      scope: ['email'],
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
    };
    done(null, oauthProfile);
  }
}
