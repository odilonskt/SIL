export interface OAuthProfile {
  provider: 'GOOGLE';
  providerAccountId: string;
  email?: string;
  name?: string;
  // true só quando o PRÓPRIO PROVEDOR afirma que o e-mail foi verificado
  // (ex.: `email_verified` do Google). Nunca inferir a partir de o perfil
  // simplesmente trazer um e-mail (fix-oauth-account-takeover).
  emailVerified: boolean;
}

export type OAuthDoneCallback = (err: Error | null, profile?: OAuthProfile) => void;
