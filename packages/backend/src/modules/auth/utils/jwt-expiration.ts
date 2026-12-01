import type { JwtSignOptions } from '@nestjs/jwt';

// `JWT_EXPIRATION` (validado por `env.schema.ts`): inteiro + unidade s|m|h|d|w. A mesma duracao vale
// para o JWT, para `Session.expiresAt` e para o `maxAge` do cookie, para nunca divergirem.
export const DEFAULT_JWT_EXPIRATION = '7d';

const UNIT_MS = {
  s: 1000,
  m: 60 * 1000,
  h: 60 * 60 * 1000,
  d: 24 * 60 * 60 * 1000,
  w: 7 * 24 * 60 * 60 * 1000,
} as const;

export function jwtExpirationToMs(value: string): number {
  const match = /^([1-9]\d*)([smhdw])$/.exec(value);
  if (!match) {
    throw new Error(`JWT_EXPIRATION invalida: ${value}`);
  }
  return Number(match[1]) * UNIT_MS[match[2] as keyof typeof UNIT_MS];
}

// O schema ja barra valores invalidos no startup; o fallback so cobre config ausente (testes, mocks).
type ExpiresIn = NonNullable<JwtSignOptions['expiresIn']>;

export function resolveJwtExpiration(raw: unknown): { value: ExpiresIn; ms: number } {
  const asExpiresIn = (v: string) => v as ExpiresIn;
  if (typeof raw === 'string') {
    try {
      return { value: asExpiresIn(raw), ms: jwtExpirationToMs(raw) };
    } catch {
      /* cai no padrao */
    }
  }
  return {
    value: asExpiresIn(DEFAULT_JWT_EXPIRATION),
    ms: jwtExpirationToMs(DEFAULT_JWT_EXPIRATION),
  };
}
