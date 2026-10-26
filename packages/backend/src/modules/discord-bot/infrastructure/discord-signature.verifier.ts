import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import nacl from 'tweetnacl';

/**
 * Verifica a assinatura Ed25519 que o Discord manda em todo POST de
 * interação (`X-Signature-Ed25519` + `X-Signature-Timestamp`), sobre
 * `timestamp + corpo bruto` — por isso precisa do Buffer exato do corpo
 * (`req.rawBody`, habilitado em `main.ts`), nunca do objeto já parseado.
 * Sem isso, qualquer um poderia forjar uma interação de slash command.
 */
@Injectable()
export class DiscordSignatureVerifier {
  constructor(private readonly config: ConfigService) {}

  verify(
    signatureHex: string | undefined,
    timestamp: string | undefined,
    rawBody?: Buffer,
  ): boolean {
    const publicKeyHex = this.config.get<string>('DISCORD_PUBLIC_KEY');
    if (!publicKeyHex || !signatureHex || !timestamp || !rawBody) {
      return false;
    }

    try {
      const message = Buffer.concat([Buffer.from(timestamp, 'utf8'), rawBody]);
      return nacl.sign.detached.verify(
        message,
        Buffer.from(signatureHex, 'hex'),
        Buffer.from(publicKeyHex, 'hex'),
      );
    } catch {
      return false;
    }
  }
}
