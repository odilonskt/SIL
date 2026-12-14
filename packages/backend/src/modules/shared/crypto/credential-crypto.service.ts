import { Injectable, InternalServerErrorException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'crypto';

const ALGORITHM = 'aes-256-gcm';
// Mesmo sal e parâmetros de sempre: mudar qualquer um invalida todas as credenciais já gravadas.
const KEY_DERIVATION_SALT = 'feedback-pro-social-connection-credential';
const IV_BYTES = 12;
const AUTH_TAG_BYTES = 16;
const FORMAT_VERSION = 'v1';

type StoredParts = { ivHex: string; authTagHex: string; dataHex: string };

/**
 * Criptografa/descriptografa credenciais de terceiros (ex.: token de bot do
 * Telegram, access token do WhatsApp Business) antes de persistir no banco —
 * SocialConnection.credential nunca deve ficar em texto puro em repouso.
 *
 * Formato novo: `v1:iv:tag:dados` (hex). O legado `iv:tag:dados` continua legível.
 * Rotação: CREDENTIAL_ENCRYPTION_KEY cifra; CREDENTIAL_ENCRYPTION_KEY_PREVIOUS só decifra
 * (procedimento em docs/DEPLOY_AWS.md). Mensagens de erro são fixas e nunca citam segredo nem texto claro.
 */
@Injectable()
export class CredentialCryptoService {
  // scrypt é caro e síncrono: derivamos uma vez por segredo e reaproveitamos (no máximo 2 entradas: atual e anterior).
  private readonly derivedKeys = new Map<string, Buffer>();

  constructor(private readonly config: ConfigService) {}

  private deriveKey(secret: string): Buffer {
    let key = this.derivedKeys.get(secret);
    if (!key) {
      key = scryptSync(secret, KEY_DERIVATION_SALT, 32);
      this.derivedKeys.set(secret, key);
    }
    return key;
  }

  private getCurrentKey(): Buffer {
    const secret = this.config.get<string>('CREDENTIAL_ENCRYPTION_KEY');
    if (!secret) {
      throw new InternalServerErrorException(
        'CREDENTIAL_ENCRYPTION_KEY não configurada — necessária para armazenar credenciais de canais com segurança',
      );
    }
    return this.deriveKey(secret);
  }

  /** Segredos de decifragem em ordem: atual primeiro, anterior (rotação) depois. A derivação só ocorre se for preciso. */
  private getDecryptionSecrets(): string[] {
    const secrets = [
      this.config.get<string>('CREDENTIAL_ENCRYPTION_KEY'),
      this.config.get<string>('CREDENTIAL_ENCRYPTION_KEY_PREVIOUS'),
    ].filter((secret): secret is string => Boolean(secret));
    if (secrets.length === 0) this.getCurrentKey(); // lança o erro de configuração ausente
    return secrets;
  }

  private parse(ciphertext: string): { legacy: boolean; parts: StoredParts } {
    const segments = typeof ciphertext === 'string' ? ciphertext.split(':') : [];
    const legacy = segments.length === 3;
    const fields =
      segments.length === 4 && segments[0] === FORMAT_VERSION ? segments.slice(1) : segments;
    const [ivHex, authTagHex, dataHex] = fields;
    const valid =
      (legacy || fields.length === 3) &&
      /^[0-9a-f]+$/i.test(ivHex ?? '') &&
      /^[0-9a-f]+$/i.test(authTagHex ?? '') &&
      /^[0-9a-f]+$/i.test(dataHex ?? '') &&
      ivHex.length === IV_BYTES * 2 &&
      authTagHex.length === AUTH_TAG_BYTES * 2;
    if (!valid) {
      throw new InternalServerErrorException('Credencial armazenada em formato inválido');
    }
    return { legacy, parts: { ivHex, authTagHex, dataHex } };
  }

  private tryDecrypt(parts: StoredParts, key: Buffer): string | null {
    try {
      const decipher = createDecipheriv(ALGORITHM, key, Buffer.from(parts.ivHex, 'hex'), {
        authTagLength: AUTH_TAG_BYTES,
      });
      decipher.setAuthTag(Buffer.from(parts.authTagHex, 'hex'));
      const decrypted = Buffer.concat([
        decipher.update(Buffer.from(parts.dataHex, 'hex')),
        decipher.final(),
      ]);
      return decrypted.toString('utf8');
    } catch {
      return null; // chave errada ou dado adulterado: o GCM não distingue, e não vazamos o motivo
    }
  }

  /** Devolve o texto claro e o índice da chave que decifrou (0 = atual). */
  private decryptWithKeys(ciphertext: string): {
    plaintext: string;
    keyIndex: number;
    legacy: boolean;
  } {
    const { legacy, parts } = this.parse(ciphertext);
    const secrets = this.getDecryptionSecrets();
    for (let keyIndex = 0; keyIndex < secrets.length; keyIndex++) {
      const plaintext = this.tryDecrypt(parts, this.deriveKey(secrets[keyIndex]));
      if (plaintext !== null) return { plaintext, keyIndex, legacy };
    }
    throw new InternalServerErrorException('Credencial armazenada não pôde ser decifrada');
  }

  encrypt(plaintext: string): string {
    const iv = randomBytes(IV_BYTES);
    const cipher = createCipheriv(ALGORITHM, this.getCurrentKey(), iv, {
      authTagLength: AUTH_TAG_BYTES,
    });
    const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
    const authTag = cipher.getAuthTag();
    return [FORMAT_VERSION, ...[iv, authTag, encrypted].map((buf) => buf.toString('hex'))].join(
      ':',
    );
  }

  decrypt(ciphertext: string): string {
    return this.decryptWithKeys(ciphertext).plaintext;
  }

  /**
   * true quando o valor está no formato legado ou só abre com a chave anterior: regrave com `encrypt`.
   * Lança o mesmo erro de `decrypt` se o valor for inválido ou não abrir com nenhuma chave.
   */
  needsReencrypt(ciphertext: string): boolean {
    const { keyIndex, legacy } = this.decryptWithKeys(ciphertext);
    if (legacy) return true;
    const current = this.config.get<string>('CREDENTIAL_ENCRYPTION_KEY');
    // sem chave atual, o índice 0 já é a anterior
    return current ? keyIndex > 0 : true;
  }
}
