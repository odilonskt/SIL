import { Injectable, InternalServerErrorException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes, scryptSync } from 'crypto';

const ALGORITHM = 'aes-256-gcm';
// Salt do formato antigo (sem prefixo): só serve para ler o que já está no banco.
const LEGACY_SALT = 'feedback-pro-social-connection-credential';
const HKDF_INFO = 'feedback-pro:credential:v1';
const V1_PREFIX = 'v1:';

interface DerivedKeys {
  v1: Buffer;
  legacy: Buffer;
}

/**
 * Criptografa/descriptografa credenciais de terceiros (ex.: token de bot do
 * Telegram, access token do WhatsApp Business) antes de persistir no banco —
 * SocialConnection.credential nunca deve ficar em texto puro em repouso.
 *
 * Formato novo: `v1:<iv>:<tag>:<dados>` (chave por HKDF). Formato antigo, sem prefixo, só é lido
 * (chave por scrypt). Rotação: a chave nova em CREDENTIAL_ENCRYPTION_KEY e a antiga em
 * CREDENTIAL_ENCRYPTION_KEY_PREVIOUS; `decrypt` tenta as duas, `encrypt` usa só a atual.
 */
@Injectable()
export class CredentialCryptoService {
  // A derivação é cara (scrypt bloqueia o event loop): uma vez por valor de chave, não por chamada.
  private readonly derived = new Map<string, DerivedKeys>();

  constructor(private readonly config: ConfigService) {}

  private derive(secret: string): DerivedKeys {
    let keys = this.derived.get(secret);
    if (!keys) {
      keys = {
        v1: Buffer.from(hkdfSync('sha256', secret, Buffer.alloc(0), HKDF_INFO, 32)),
        legacy: scryptSync(secret, LEGACY_SALT, 32),
      };
      this.derived.set(secret, keys);
    }
    return keys;
  }

  private currentSecret(): string {
    const secret = this.config.get<string>('CREDENTIAL_ENCRYPTION_KEY');
    if (!secret) {
      throw new InternalServerErrorException(
        'CREDENTIAL_ENCRYPTION_KEY não configurada — necessária para armazenar credenciais de canais com segurança',
      );
    }
    return secret;
  }

  encrypt(plaintext: string): string {
    const iv = randomBytes(12);
    const cipher = createCipheriv(ALGORITHM, this.derive(this.currentSecret()).v1, iv);
    const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
    const authTag = cipher.getAuthTag();
    return V1_PREFIX + [iv, authTag, encrypted].map((buf) => buf.toString('hex')).join(':');
  }

  decrypt(ciphertext: string): string {
    const isV1 = ciphertext.startsWith(V1_PREFIX);
    const [ivHex, authTagHex, dataHex, ...extra] = (
      isV1 ? ciphertext.slice(V1_PREFIX.length) : ciphertext
    ).split(':');
    if (!ivHex || !authTagHex || !dataHex || extra.length) {
      throw new InternalServerErrorException('Credencial armazenada em formato inválido');
    }

    const secrets = [this.currentSecret()];
    const previous = this.config.get<string>('CREDENTIAL_ENCRYPTION_KEY_PREVIOUS');
    if (previous) secrets.push(previous);

    for (const secret of secrets) {
      const plain = this.open(secret, isV1, ivHex, authTagHex, dataHex);
      if (plain !== undefined) return plain;
    }
    throw new InternalServerErrorException(
      'Credencial não pôde ser decifrada com as chaves configuradas',
    );
  }

  private open(
    secret: string,
    isV1: boolean,
    ivHex: string,
    authTagHex: string,
    dataHex: string,
  ): string | undefined {
    const keys = this.derive(secret);
    try {
      const decipher = createDecipheriv(
        ALGORITHM,
        isV1 ? keys.v1 : keys.legacy,
        Buffer.from(ivHex, 'hex'),
      );
      decipher.setAuthTag(Buffer.from(authTagHex, 'hex'));
      return Buffer.concat([decipher.update(Buffer.from(dataHex, 'hex')), decipher.final()]).toString(
        'utf8',
      );
    } catch {
      return undefined; // etiqueta GCM não confere com esta chave
    }
  }

  /** `true` se o valor está no formato antigo ou só abre com a chave anterior: deve ser regravado. */
  needsRewrite(ciphertext: string): boolean {
    if (!ciphertext.startsWith(V1_PREFIX)) return true;
    const [ivHex, authTagHex, dataHex] = ciphertext.slice(V1_PREFIX.length).split(':');
    return this.open(this.currentSecret(), true, ivHex, authTagHex, dataHex) === undefined;
  }
}
