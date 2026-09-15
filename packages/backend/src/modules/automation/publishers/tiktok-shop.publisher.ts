import { Injectable } from '@nestjs/common';
import { SocialPublishResult, SocialPublisher } from './social-publisher.interface';

// TikTok Shop não tem um "postar mensagem no canal" como os outros —
// a API de afiliados deles só cobre gerar um link de promoção pra um
// produto que o vendedor já liberou pro criador (fluxo próprio em
// tiktok-shop.controller.ts), não broadcast de conteúdo livre. Uma
// conexão TIKTOK_SHOP nunca deveria ser anexada a uma campanha/sales
// post; se acontecer, falha com uma mensagem clara em vez de fingir êxito.
@Injectable()
export class TikTokShopPublisher implements SocialPublisher {
  async publish(): Promise<SocialPublishResult> {
    return {
      success: false,
      errorMessage:
        'TikTok Shop não publica mensagens em campanhas — gere o link de um produto na seção TikTok Shop das automações',
    };
  }
}
