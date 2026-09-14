export interface OAuthProfile {
  provider: 'GOOGLE' | 'MICROSOFT' | 'META';
  providerAccountId: string;
  email?: string;
  name?: string;
}

export type OAuthDoneCallback = (
  err: Error | null,
  profile?: OAuthProfile,
) => void;
