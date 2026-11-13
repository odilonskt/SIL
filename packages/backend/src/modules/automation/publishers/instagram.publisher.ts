import { Injectable } from '@nestjs/common';
import {
  hasId,
  httpFailure,
  invalidCredentialFailure,
  networkFailure,
  parseCredential,
  readJson,
  safeFetch,
  unconfirmedFailure,
} from './publisher-errors';
import {
  SocialPublishPayload,
  SocialPublishResult,
  SocialPublisher,
} from './social-publisher.interface';

interface InstagramCredential {
  igUserId: string;
  accessToken: string;
}

interface InstagramMediaResponse {
  id?: string;
}

const LABEL = 'Instagram';

@Injectable()
export class InstagramPublisher implements SocialPublisher {
  async publish(credential: string, payload: SocialPublishPayload): Promise<SocialPublishResult> {
    if (!payload.imageUrl) {
      return {
        success: false,
        errorMessage: 'Instagram exige uma imagem para publicar no feed',
      };
    }

    const cred = parseCredential<InstagramCredential>(credential);
    if (!cred) {
      return invalidCredentialFailure(LABEL);
    }
    const { igUserId, accessToken } = cred;

    const containerResponse = await safeFetch(
      `https://graph.facebook.com/v19.0/${igUserId}/media?access_token=${accessToken}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          image_url: payload.imageUrl,
          caption: payload.message,
        }),
      },
    );
    if (!containerResponse) {
      return networkFailure(LABEL);
    }

    const container = await readJson<InstagramMediaResponse>(containerResponse);
    if (!containerResponse.ok || !container.id) {
      return httpFailure(LABEL, containerResponse.status);
    }

    const publishResponse = await safeFetch(
      `https://graph.facebook.com/v19.0/${igUserId}/media_publish?access_token=${accessToken}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ creation_id: container.id }),
      },
    );
    if (!publishResponse) {
      return networkFailure(LABEL);
    }
    if (!publishResponse.ok) {
      return httpFailure(LABEL, publishResponse.status);
    }
    // media_publish devolve o id da mídia publicada; sem ele (ex.: HTML de gateway com 200) não há confirmação.
    const published = await readJson<InstagramMediaResponse>(publishResponse);
    if (!hasId(published.id)) {
      return unconfirmedFailure(LABEL);
    }

    return { success: true };
  }
}
