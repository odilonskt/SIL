import { Injectable } from '@nestjs/common';
import { SocialPlatform } from '../../../generated/prisma/client';
import { getChannelCharLimit } from './channel-char-limits';
import { ChannelSignatureService } from './channel-signature.service';
import { ComposedPublication, composePublicationMessage } from './utils/publication-message';

export interface PublicationTarget {
  connectionId?: string;
  platform: SocialPlatform;
}

export interface PublicationInput {
  /** Corpo do post, ou um texto que já passou por aqui (a composição é idempotente). */
  text: string;
  /** O post leva link de afiliado: então leva o aviso (BR-PUB-010). */
  affiliate: boolean;
  /** O post leva imagem: no Telegram a legenda de foto tem teto menor que o texto puro. */
  hasImage: boolean;
}

/**
 * Único lugar que monta o texto FINAL de um alvo (BR-PUB-010 e BR-PUB-011): corpo + aviso de afiliado + assinatura do
 * canal, dentro do limite de caracteres. Campanha, composer, prévia e envio chamam este serviço, então o que a prévia
 * mostra é o que o publisher envia. A assinatura é lida escopada pelo dono (`ChannelSignatureService`).
 */
@Injectable()
export class PublicationMessageService {
  constructor(private readonly signatures: ChannelSignatureService) {}

  async forTarget(
    userId: string,
    target: PublicationTarget,
    { text, affiliate, hasImage }: PublicationInput,
  ): Promise<ComposedPublication & { limit: number }> {
    const signature = await this.signatures.resolveForTarget(userId, {
      connectionId: target.connectionId,
      platform: target.platform,
    });
    const limit = getChannelCharLimit(target.platform, { hasImage });
    return { ...composePublicationMessage({ text, signature, affiliate, limit }), limit };
  }
}
