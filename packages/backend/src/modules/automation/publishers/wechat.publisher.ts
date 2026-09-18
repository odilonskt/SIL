import { Injectable } from '@nestjs/common';
import {
  SocialPublishPayload,
  SocialPublishResult,
  SocialPublisher,
} from './social-publisher.interface';

interface WeChatCredential {
  appId: string;
  appSecret: string;
  // A API de rascunho/publicação do WeChat Official Account exige uma
  // imagem de capa já enviada como material permanente — não dá pra gerar
  // isso a partir de uma URL comum, então quem conecta precisa subir a
  // imagem pela Biblioteca de Materiais do próprio WeChat e colar o
  // media_id retornado.
  thumbMediaId: string;
  author?: string;
}

interface WeChatTokenResponse {
  access_token?: string;
  errcode?: number;
  errmsg?: string;
}

interface WeChatDraftResponse {
  media_id?: string;
  errcode?: number;
  errmsg?: string;
}

interface WeChatPublishResponse {
  errcode?: number;
  errmsg?: string;
  publish_id?: string;
}

const WECHAT_TITLE_MAX_LENGTH = 64;

interface WeChatStepFailure {
  success: false;
  errorMessage: string;
}

/**
 * Fluxo oficial da WeChat Official Account Platform: obter access_token
 * (client_credential), criar um rascunho (draft/add) e então submeter esse
 * rascunho pra publicação (freepublish/submit). Não existe um endpoint de
 * "post de texto simples" — todo conteúdo vira um artigo com capa.
 */
@Injectable()
export class WeChatPublisher implements SocialPublisher {
  async publish(credential: string, payload: SocialPublishPayload): Promise<SocialPublishResult> {
    const cred = JSON.parse(credential) as WeChatCredential;

    const token = await this.getAccessToken(cred);
    if (!token.success) {
      return token;
    }

    const draft = await this.createDraft(token.accessToken, cred, payload);
    if (!draft.success) {
      return draft;
    }

    return this.submitForPublish(token.accessToken, draft.mediaId);
  }

  private async getAccessToken(
    cred: WeChatCredential,
  ): Promise<{ success: true; accessToken: string } | WeChatStepFailure> {
    const url = new URL('https://api.weixin.qq.com/cgi-bin/token');
    url.searchParams.set('grant_type', 'client_credential');
    url.searchParams.set('appid', cred.appId);
    url.searchParams.set('secret', cred.appSecret);

    const response = await fetch(url.toString());
    const body = (await response.json().catch(() => ({}))) as WeChatTokenResponse;

    if (!body.access_token) {
      return {
        success: false,
        errorMessage: body.errmsg ?? `WeChat não retornou access_token (${response.status})`,
      };
    }

    return { success: true, accessToken: body.access_token };
  }

  private async createDraft(
    accessToken: string,
    cred: WeChatCredential,
    payload: SocialPublishPayload,
  ): Promise<{ success: true; mediaId: string } | WeChatStepFailure> {
    const response = await fetch(
      `https://api.weixin.qq.com/cgi-bin/draft/add?access_token=${accessToken}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          articles: [
            {
              title: payload.message.slice(0, WECHAT_TITLE_MAX_LENGTH),
              author: cred.author ?? '',
              content: payload.message,
              thumb_media_id: cred.thumbMediaId,
            },
          ],
        }),
      },
    );

    const body = (await response.json().catch(() => ({}))) as WeChatDraftResponse;
    if (!body.media_id) {
      return {
        success: false,
        errorMessage: body.errmsg ?? `WeChat recusou o rascunho (${response.status})`,
      };
    }

    return { success: true, mediaId: body.media_id };
  }

  private async submitForPublish(
    accessToken: string,
    mediaId: string,
  ): Promise<SocialPublishResult> {
    const response = await fetch(
      `https://api.weixin.qq.com/cgi-bin/freepublish/submit?access_token=${accessToken}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ media_id: mediaId }),
      },
    );

    const body = (await response.json().catch(() => ({}))) as WeChatPublishResponse;
    if (body.errcode) {
      return {
        success: false,
        errorMessage: body.errmsg ?? `WeChat recusou a publicação (errcode ${body.errcode})`,
      };
    }

    return { success: true };
  }
}
