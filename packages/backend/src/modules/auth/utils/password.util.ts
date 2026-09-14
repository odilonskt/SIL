import * as argon2 from 'argon2';
import * as bcrypt from 'bcryptjs';

export function hashPassword(plain: string): Promise<string> {
  return argon2.hash(plain, { type: argon2.argon2id });
}

// Hashes created before the Argon2id migration are bcrypt ($2a$/$2b$/$2y$);
// verify against whichever algorithm produced the stored hash so existing
// users aren't forced to reset their password.
export function verifyPassword(hash: string, plain: string): Promise<boolean> {
  if (hash.startsWith('$argon2')) {
    return argon2.verify(hash, plain);
  }
  return bcrypt.compare(plain, hash);
}

export function isLegacyHash(hash: string): boolean {
  return !hash.startsWith('$argon2');
}
