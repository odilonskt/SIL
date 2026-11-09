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

interface WeiboCredential {
  accessToken: string;
}

interface WeiboResponse {
  error?: string;
  error_code?: number;
  // statuses/share devolve o weibo criado: `id` (int64) e `idstr` (o mesmo, em texto).
  id?: number | string;
  idstr?: string;
}

const LABEL = 'Weibo';
const SHARE_URL = 'https://api.weibo.com/2/statuses/share.json';

/**
 * statuses/share é a "interface padrão" (普通接口) do Weibo Open Platform,
 * liberada por padrão pra apps de terceiros — diferente de statuses/update,
 * que exige revisão avançada da plataforma. Por isso publicamos por ela.
 */
@Injectable()
export class WeiboPublisher implements SocialPublisher {
  async publish(credential: string, payload: SocialPublishPayload): Promise<SocialPublishResult> {
    const cred = parseCredential<WeiboCredential>(credential);
    if (!cred) {
      return invalidCredentialFailure(LABEL);
    }

    const form = new FormData();
    form.set('access_token', cred.accessToken);
    form.set('status', payload.message);

    if (payload.imageUrl) {
      const image = await safeFetch(payload.imageUrl);
      const blob = image?.ok ? await image.blob().catch(() => null) : null;
      if (blob) {
        form.set('pic', blob);
      }
    }

    const response = await safeFetch(SHARE_URL, { method: 'POST', body: form });
    if (!response) {
      return networkFailure(LABEL);
    }

    const body = await readJson<WeiboResponse>(response);
    if (!response.ok) {
      return httpFailure(LABEL, response.status);
    }
    if (body.error) {
      // Erro de aplicação com HTTP 200: falha permanente.
      return rejectedFailure(LABEL);
    }
    if (!hasId(body.idstr) && !hasId(body.id)) {
      return unconfirmedFailure(LABEL);
    }

    return { success: true };
  }
}
