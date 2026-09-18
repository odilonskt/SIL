import { Injectable } from '@nestjs/common';
import {
  SocialPublishPayload,
  SocialPublishResult,
  SocialPublisher,
} from './social-publisher.interface';

const POSTIZ_CLOUD_BASE_URL = 'https://api.postiz.com/public/v1';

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

interface PostizErrorResponse {
  message?: string | string[];
  error?: string;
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
    const cred = JSON.parse(credential) as PostizCredential;
    const baseUrl = (cred.baseUrl ?? POSTIZ_CLOUD_BASE_URL).replace(/\/+$/, '');

    const response = await fetch(`${baseUrl}/posts`, {
      method: 'POST',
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

    if (!response.ok) {
      const body = (await response.json().catch(() => ({}))) as PostizErrorResponse;
      const message = Array.isArray(body.message) ? body.message.join(', ') : body.message;
      return {
        success: false,
        errorMessage: message ?? body.error ?? `Postiz respondeu ${response.status}`,
      };
    }

    const result = (await response.json().catch(() => [])) as PostizPostResult[];
    if (!result[0]?.postId) {
      return { success: false, errorMessage: 'Postiz não confirmou a publicação' };
    }

    return { success: true };
  }
}
