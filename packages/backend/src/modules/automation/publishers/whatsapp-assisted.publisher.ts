import { Injectable } from '@nestjs/common';
import {
  SocialPublishPayload,
  SocialPublishResult,
  SocialPublisher,
} from './social-publisher.interface';

/**
 * WhatsApp em envio assistido (#176): não chama API nenhuma. A API oficial não alcança os grupos que o afiliado já
 * administra (docs/WHATSAPP_LIMITES.md), então o texto fica pronto e o dono envia pelo deep link `wa.me`.
 * `assisted: true` faz o `dispatch` gravar o destino como ASSISTED; só a confirmação do dono o leva a SENT.
 * A credencial é ignorada (a conexão guarda `{}`) e a imagem não vai: o `wa.me?text=` só leva texto.
 */
@Injectable()
export class WhatsAppAssistedPublisher implements SocialPublisher {
  publish(_credential: string, _payload: SocialPublishPayload): Promise<SocialPublishResult> {
    return Promise.resolve({ success: true, assisted: true });
  }
}
