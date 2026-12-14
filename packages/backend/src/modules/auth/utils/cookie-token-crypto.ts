import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'crypto';

// Camada extra sobre o JWT assinado: o cookie guarda o JWT cifrado (AES-256-GCM), não o JWT em claro.
// O servidor continua tratando o JWT puro (sessão, hash, verify); só a borda do cookie cifra/decifra.
const PREFIX = 'e1.';
const SALT = 'sil-jwt-cookie-encryption';

// scrypt é caro e roda em toda requisição autenticada: deriva uma vez por chave (mesmo resultado, mesmo formato).
// shortcut: cache sem limite; o segredo vem do ambiente (1 ou 2 valores por processo), então não cresce.
const derived = new Map<string, Buffer>();
const key = (secret: string): Buffer => {
  let k = derived.get(secret);
  if (!k) {
    k = scryptSync(secret, SALT, 32);
    derived.set(secret, k);
  }
  return k;
};

/** Sem chave configurada (dev/test) devolve o token como está; em produção o schema exige a chave. */
export function sealToken(token: string, secret?: string): string {
  if (!secret) return token;
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key(secret), iv);
  const data = Buffer.concat([cipher.update(token, 'utf8'), cipher.final()]);
  return PREFIX + Buffer.concat([iv, cipher.getAuthTag(), data]).toString('base64url');
}

/** Devolve o JWT puro, ou undefined se o cookie for adulterado, antigo (sem cifra) ou de outra chave. */
export function openToken(sealed: unknown, secret?: string): string | undefined {
  // cookie-parser devolve objeto para cookie `j:{...}`: só string vira token.
  if (typeof sealed !== 'string' || !sealed) return undefined;
  if (!secret) return sealed;
  if (!sealed.startsWith(PREFIX)) return undefined;
  try {
    const raw = Buffer.from(sealed.slice(PREFIX.length), 'base64url');
    const decipher = createDecipheriv('aes-256-gcm', key(secret), raw.subarray(0, 12));
    decipher.setAuthTag(raw.subarray(12, 28));
    return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString('utf8');
  } catch {
    return undefined;
  }
}
