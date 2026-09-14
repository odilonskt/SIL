import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { Strategy } from 'passport-microsoft';
import { OAuthDoneCallback, OAuthProfile } from './oauth-profile.interface';

interface MicrosoftProfile {
  id: string;
  displayName?: string;
  emails?: { value: string }[];
}

@Injectable()
export class MicrosoftStrategy extends PassportStrategy(Strategy, 'microsoft') {
  constructor(configService: ConfigService) {
    super({
      clientID: configService.get('MICROSOFT_CLIENT_ID', 'not-configured'),
      clientSecret: configService.get(
        'MICROSOFT_CLIENT_SECRET',
        'not-configured',
      ),
      callbackURL: configService.get(
        'MICROSOFT_CALLBACK_URL',
        'http://localhost:3001/auth/microsoft/callback',
      ),
      scope: ['user.read'],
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
    };
    done(null, oauthProfile);
  }
}
