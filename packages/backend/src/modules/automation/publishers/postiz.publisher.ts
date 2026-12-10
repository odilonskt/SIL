import { Injectable } from '@nestjs/common';
import { assertSafeEgressUrl } from '../../shared/http/egress-guard';
import {
  httpFailure,
  invalidCredentialFailure,
  isHttpUrl,
  networkFailure,
  parseCredential,
  safeFetch,
  safeFetchPublic,
  readJson,
  unconfirmedFailure,
} from './publisher-errors';
import {
  SocialPublishPayload,
  SocialPublishResult,
  SocialPublisher,
} from './social-publisher.interface';

const BASE_URL_MAX_LENGTH = 2048;
const POSTIZ_CLOUD_BASE_URL = 'https://api.postiz.com/public/v1';
const LABEL = 'Postiz';

interface PostizCredential {
  apiKey: string;
  integrationId: string;
  // Valor de __type esperado pelo Postiz para a rede conectada nesse
  // integrationId (ex.: "x", "telegram", "instagram") — cada rede tem seu
  // próprio schema de settings, então não adivinhamos aqui.
  type: string;
  // URL base da instância self-hosted do usuário. Se omitida, usa o Postiz
  // Cloud oficial (api.postiz.com).
  baseUrl?: string;
  // Campos extras exigidos pelo schema de settings daquela rede específica
  // no Postiz (ex.: who_can_reply_post pro X, title/type pro YouTube).
  settings?: Record<string, unknown>;
}

interface PostizPostResult {
  postId?: string;
  integration?: string;
}

/**
 * O Postiz é um agregador: uma única API pública publica em qualquer rede
 * que o usuário já conectou dentro da própria conta/instância Postiz dele
 * (Postiz cuida do OAuth de cada rede). Por isso o publisher só fala com a
 * API pública oficial do Postiz — nunca com as redes sociais diretamente.
 */
@Injectable()
export class PostizPublisher implements SocialPublisher {
  async publish(credential: string, payload: SocialPublishPayload): Promise<SocialPublishResult> {
    const cred = parseCredential<PostizCredential>(credential);
    if (!cred) {
      return invalidCredentialFailure(LABEL);
    }
    const baseUrl = String(cred.baseUrl ?? POSTIZ_CLOUD_BASE_URL).replace(/\/+$/, '');
    // URL inválida faria o fetch lançar TypeError (virava falha de rede retryable).
    if (baseUrl.length > BASE_URL_MAX_LENGTH || !isHttpUrl(baseUrl)) {
      return invalidCredentialFailure(LABEL);
    }
    // Postiz self-hosted (#28): o host é do usuário, então só https público, nunca a rede interna.
    if (cred.baseUrl !== undefined) {
      try {
        await assertSafeEgressUrl(baseUrl);
      } catch {
        return invalidCredentialFailure(LABEL);
      }
    }

    // Nuvem do Postiz: host oficial. Self-hosted: host do usuário, conexão com IP validado.
    const send = cred.baseUrl === undefined ? safeFetch : safeFetchPublic;
    const response = await send(`${baseUrl}/posts`, {
      method: 'POST',
      redirect: 'manual',
      headers: {
        Authorization: cred.apiKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        type: 'now',
        date: new Date().toISOString(),
        shortLink: false,
        tags: [],
        posts: [
          {
            integration: { id: cred.integrationId },
            value: [
              {
                content: payload.message,
                image: payload.imageUrl ? [{ id: '', path: payload.imageUrl }] : [],
              },
            ],
            settings: { __type: cred.type, ...(cred.settings ?? {}) },
          },
        ],
      }),
    });

    if (!response) {
      return networkFailure(LABEL);
    }
    if (!response.ok) {
      return httpFailure(LABEL, response.status);
    }

    const result = await readJson<PostizPostResult[]>(response, []);
    if (!result[0]?.postId) {
      return unconfirmedFailure(LABEL);
    }

    return { success: true };
  }
}
