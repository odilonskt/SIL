export interface OAuthProfile {
  provider: 'GOOGLE' | 'MICROSOFT' | 'META';
  providerAccountId: string;
  email?: string;
  name?: string;
  // true só quando o PRÓPRIO PROVEDOR afirma que o e-mail foi verificado
  // (ex.: `email_verified` do Google). Nunca inferir a partir de o perfil
  // simplesmente trazer um e-mail — Microsoft e Meta, do jeito que o código
  // consome os perfis delas, não afirmam isso (fix-oauth-account-takeover).
  emailVerified: boolean;
}

export type OAuthDoneCallback = (err: Error | null, profile?: OAuthProfile) => void;
