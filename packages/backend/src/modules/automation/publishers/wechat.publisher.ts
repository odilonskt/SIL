import { Injectable } from '@nestjs/common';
import {
  hasId,
  httpFailure,
  invalidCredentialFailure,
  networkFailure,
  parseCredential,
  readJson,
  rejectedFailure,
  safeFetch,
  unconfirmedFailure,
} from './publisher-errors';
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
}

interface WeChatDraftResponse {
  media_id?: string;
}

interface WeChatPublishResponse {
  errcode?: number;
  publish_id?: string | number;
}

const LABEL = 'WeChat';
const WECHAT_TITLE_MAX_LENGTH = 64;

/**
 * Fluxo oficial da WeChat Official Account Platform: obter access_token
 * (client_credential), criar um rascunho (draft/add) e então submeter esse
 * rascunho pra publicação (freepublish/submit). Não existe um endpoint de
 * "post de texto simples" — todo conteúdo vira um artigo com capa.
 */
@Injectable()
export class WeChatPublisher implements SocialPublisher {
  async publish(credential: string, payload: SocialPublishPayload): Promise<SocialPublishResult> {
    const cred = parseCredential<WeChatCredential>(credential);
    if (!cred) {
      return invalidCredentialFailure(LABEL);
    }

    const token = await this.getAccessToken(cred);
    if (typeof token !== 'string') {
      return token;
    }

    const mediaId = await this.createDraft(token, cred, payload);
    if (typeof mediaId !== 'string') {
      return mediaId;
    }

    return this.submitForPublish(token, mediaId);
  }

  // Cada passo devolve o valor (string) ou a falha já classificada.
  private async getAccessToken(cred: WeChatCredential): Promise<string | SocialPublishResult> {
    const url = new URL('https://api.weixin.qq.com/cgi-bin/token');
    url.searchParams.set('grant_type', 'client_credential');
    url.searchParams.set('appid', String(cred.appId));
    url.searchParams.set('secret', String(cred.appSecret));

    const response = await safeFetch(url);
    if (!response) {
      return networkFailure(LABEL);
    }

    const body = await readJson<WeChatTokenResponse>(response);
    return body.access_token ?? this.failure(response);
  }

  // HTTP 200 sem o campo esperado é erro de aplicação (errcode): recusa permanente.
  private failure(response: Response): SocialPublishResult {
    return response.ok ? rejectedFailure(LABEL) : httpFailure(LABEL, response.status);
  }

  private async createDraft(
    accessToken: string,
    cred: WeChatCredential,
    payload: SocialPublishPayload,
  ): Promise<string | SocialPublishResult> {
    const response = await safeFetch(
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
    if (!response) {
      return networkFailure(LABEL);
    }

    const body = await readJson<WeChatDraftResponse>(response);
    return body.media_id ?? this.failure(response);
  }

  private async submitForPublish(
    accessToken: string,
    mediaId: string,
  ): Promise<SocialPublishResult> {
    const response = await safeFetch(
      `https://api.weixin.qq.com/cgi-bin/freepublish/submit?access_token=${accessToken}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ media_id: mediaId }),
      },
    );
    if (!response) {
      return networkFailure(LABEL);
    }

    const body = await readJson<WeChatPublishResponse>(response);
    if (!response.ok) {
      return httpFailure(LABEL, response.status);
    }
    if (body.errcode) {
      return rejectedFailure(LABEL);
    }
    // freepublish/submit devolve o `publish_id` da tarefa; sem ele (ex.: HTML de gateway com 200) não há confirmação.
    if (!hasId(body.publish_id)) {
      return unconfirmedFailure(LABEL);
    }

    return { success: true };
  }
}
