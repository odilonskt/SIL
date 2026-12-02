import { Injectable } from '@nestjs/common';
import {
  SocialPublishContext,
  SocialPublishPayload,
  SocialPublishResult,
  SocialPublisher,
} from '../automation/publishers/social-publisher.interface';
import { LABEL } from './application/zapi-messages';
import { ZapiSendService } from './application/zapi-send.service';
import { parseZapiCredential } from './domain/zapi-credential';

/**
 * Adaptador entre o contrato de publishers do automation (`SocialPublisher`) e o caso de uso do WhatsApp. Não decide
 * nada: valida a credencial e delega para `ZapiSendService`.
 */
@Injectable()
export class ZapiPublisher implements SocialPublisher {
  constructor(private readonly send: ZapiSendService) {}

  publish(
    credential: string,
    payload: SocialPublishPayload,
    context?: SocialPublishContext,
  ): Promise<SocialPublishResult> {
    const parsed = parseZapiCredential(credential);
    if (!parsed || !context) {
      return Promise.resolve({ success: false, errorMessage: `Credencial de ${LABEL} inválida` });
    }
    return this.send.publishToGroup(parsed, payload, context);
  }
}
