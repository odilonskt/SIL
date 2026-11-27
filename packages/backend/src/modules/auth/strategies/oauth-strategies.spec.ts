import { ConfigService } from '@nestjs/config';
import { GoogleStrategy } from './google.strategy';
import { OAuthProfile } from './oauth-profile.interface';

// fix-oauth-account-takeover: `emailVerified` é o que distingue um e-mail
// afirmado pelo provedor de um e-mail só declarado. Google traz essa
// informação no perfil.
const configService = { get: jest.fn().mockReturnValue(undefined) } as unknown as ConfigService;

function validate(
  strategy: { validate: (...args: any[]) => any },
  profile: unknown,
): Promise<OAuthProfile | undefined> {
  return new Promise((resolve, reject) => {
    strategy.validate(
      'access-token',
      'refresh-token',
      profile,
      (err: Error | null, result?: OAuthProfile) => {
        if (err) return reject(err);
        resolve(result);
      },
    );
  });
}

describe('GoogleStrategy.validate — emailVerified', () => {
  const strategy = new GoogleStrategy(configService);

  it('verdadeiro quando o Google afirma email_verified', async () => {
    const result = await validate(strategy, {
      id: 'g-1',
      displayName: 'Nome',
      emails: [{ value: 'a@x.com', verified: true }],
    });
    expect(result?.emailVerified).toBe(true);
  });

  it('falso quando o Google afirma e-mail não verificado', async () => {
    const result = await validate(strategy, {
      id: 'g-1',
      displayName: 'Nome',
      emails: [{ value: 'a@x.com', verified: false }],
    });
    expect(result?.emailVerified).toBe(false);
  });

  it('falso quando o perfil não traz o campo verified', async () => {
    const result = await validate(strategy, {
      id: 'g-1',
      displayName: 'Nome',
      emails: [{ value: 'a@x.com' }],
    });
    expect(result?.emailVerified).toBe(false);
  });
});
