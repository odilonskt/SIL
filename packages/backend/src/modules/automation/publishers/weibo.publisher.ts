import { Injectable } from '@nestjs/common';
import {
  SocialPublishPayload,
  SocialPublishResult,
  SocialPublisher,
} from './social-publisher.interface';

interface WeiboCredential {
  accessToken: string;
}

interface WeiboErrorResponse {
  error?: string;
  error_code?: number;
}

const SHARE_URL = 'https://api.weibo.com/2/statuses/share.json';

/**
 * statuses/share é a "interface padrão" (普通接口) do Weibo Open Platform,
 * liberada por padrão pra apps de terceiros — diferente de statuses/update,
 * que exige revisão avançada da plataforma. Por isso publicamos por ela.
 */
@Injectable()
export class WeiboPublisher implements SocialPublisher {
  async publish(credential: string, payload: SocialPublishPayload): Promise<SocialPublishResult> {
    const { accessToken } = JSON.parse(credential) as WeiboCredential;

    const form = new FormData();
    form.set('access_token', accessToken);
    form.set('status', payload.message);

    if (payload.imageUrl) {
      const image = await fetch(payload.imageUrl).catch(() => null);
      if (image?.ok) {
        form.set('pic', await image.blob());
      }
    }

    const response = await fetch(SHARE_URL, { method: 'POST', body: form });
    const body = (await response.json().catch(() => ({}))) as WeiboErrorResponse;

    if (!response.ok || body.error) {
      return {
        success: false,
        errorMessage: body.error ?? `Weibo respondeu ${response.status}`,
      };
    }

    return { success: true };
  }
}
