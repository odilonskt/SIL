import { Injectable, InternalServerErrorException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'crypto';

const ALGORITHM = 'aes-256-gcm';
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

  constructor(private readonly config: ConfigService) {}

  private getKey(): Buffer {
    const secret = this.config.get<string>('CREDENTIAL_ENCRYPTION_KEY');
    if (!secret) {
      throw new InternalServerErrorException(
        'CREDENTIAL_ENCRYPTION_KEY não configurada — necessária para armazenar credenciais de canais com segurança',
      );
    }
    if (this.derived?.secret !== secret) {
      this.derived = { secret, key: scryptSync(secret, KEY_DERIVATION_SALT, 32) };
    }
    return this.derived.key;
  }

  encrypt(plaintext: string): string {
    const iv = randomBytes(12);
    const cipher = createCipheriv(ALGORITHM, this.getKey(), iv);
    const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
    const authTag = cipher.getAuthTag();
    return [iv, authTag, encrypted].map((buf) => buf.toString('hex')).join(':');
  }

  decrypt(ciphertext: string): string {
    const [ivHex, authTagHex, dataHex] = ciphertext.split(':');
    if (!ivHex || !authTagHex || !dataHex) {
      throw new InternalServerErrorException('Credencial armazenada em formato inválido');
    }

    const decipher = createDecipheriv(ALGORITHM, this.getKey(), Buffer.from(ivHex, 'hex'));
    decipher.setAuthTag(Buffer.from(authTagHex, 'hex'));

    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(dataHex, 'hex')),
      decipher.final(),
    ]);
    return decrypted.toString('utf8');
  }
}
