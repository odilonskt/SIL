import { Injectable, InternalServerErrorException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'crypto';

const ALGORITHM = 'aes-256-gcm';
const FORMAT_VERSION = 'v1';
const KEY_DERIVATION_SALT = 'feedback-pro-social-connection-credential';

/**
 * Criptografa/descriptografa credenciais de terceiros (ex.: token de bot do
 * Telegram, access token do WhatsApp Business) antes de persistir no banco —
 * SocialConnection.credential nunca deve ficar em texto puro em repouso.
 */
@Injectable()
export class CredentialCryptoService {
  // Chave derivada por scrypt uma vez por segredo (o resultado é idêntico; só evita refazer o KDF a cada chamada).
  private derived?: { secret: string; key: Buffer };
  private derivedPrevious?: { secret: string; key: Buffer };

  constructor(private readonly config: ConfigService) {}

  private deriveKey(secret: string): Buffer {
    if (this.derived?.secret !== secret) {
      this.derived = { secret, key: scryptSync(secret, KEY_DERIVATION_SALT, 32) };
    }
    return this.derived.key;
  }

  private getKey(): Buffer {
    const secret = this.config.get<string>('CREDENTIAL_ENCRYPTION_KEY');
    if (!secret) {
      throw new InternalServerErrorException(
        'CREDENTIAL_ENCRYPTION_KEY não configurada — necessária para armazenar credenciais de canais com segurança',
      );
    }
    return this.deriveKey(secret);
  }

  /** Chave anterior (rotação): só serve para abrir dado antigo, nunca para cifrar. */
  private getPreviousKey(): Buffer | undefined {
    const previous = this.config.get<string>('CREDENTIAL_ENCRYPTION_KEY_PREVIOUS');
    if (!previous || previous === this.config.get<string>('CREDENTIAL_ENCRYPTION_KEY')) {
      return undefined;
    }
    if (this.derivedPrevious?.secret !== previous) {
      this.derivedPrevious = {
        secret: previous,
        key: scryptSync(previous, KEY_DERIVATION_SALT, 32),
      };
    }
    return this.derivedPrevious.key;
  }

  /** Formato `v1:iv:tag:dados` (hex). A chave atual é sempre a que cifra. */
  encrypt(plaintext: string): string {
    const iv = randomBytes(12);
    const cipher = createCipheriv(ALGORITHM, this.getKey(), iv);
    const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
    const authTag = cipher.getAuthTag();
    return [FORMAT_VERSION, ...[iv, authTag, encrypted].map((buf) => buf.toString('hex'))].join(
      ':',
    );
  }

  /** Aceita `v1:iv:tag:dados` e o legado `iv:tag:dados`; tenta a chave atual e, se falhar, a anterior. */
  decrypt(ciphertext: string): string {
    const parts = ciphertext.split(':');
    const [ivHex, authTagHex, dataHex] = parts[0] === FORMAT_VERSION ? parts.slice(1) : parts;
    const expected = parts[0] === FORMAT_VERSION ? 4 : 3;
    if (parts.length !== expected || !ivHex || !authTagHex || !dataHex) {
      throw new InternalServerErrorException('Credencial armazenada em formato inválido');
    }

    const open = (key: Buffer): string => {
      const decipher = createDecipheriv(ALGORITHM, key, Buffer.from(ivHex, 'hex'));
      decipher.setAuthTag(Buffer.from(authTagHex, 'hex'));
      return Buffer.concat([
        decipher.update(Buffer.from(dataHex, 'hex')),
        decipher.final(),
      ]).toString('utf8');
    };

    try {
      return open(this.getKey());
    } catch (error) {
      if (error instanceof InternalServerErrorException) throw error;
      const previousKey = this.getPreviousKey();
      if (!previousKey) throw error;
      return open(previousKey);
    }
  }
}
