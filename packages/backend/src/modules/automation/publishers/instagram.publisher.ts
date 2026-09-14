import { Injectable } from '@nestjs/common';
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
  error?: { message?: string };
}

@Injectable()
export class InstagramPublisher implements SocialPublisher {
  async publish(
    credential: string,
    payload: SocialPublishPayload,
  ): Promise<SocialPublishResult> {
    if (!payload.imageUrl) {
      return {
        success: false,
        errorMessage: 'Instagram exige uma imagem para publicar no feed',
      };
    }

    const { igUserId, accessToken } = JSON.parse(
      credential,
    ) as InstagramCredential;

    const containerResponse = await fetch(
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
    const container =
      (await containerResponse.json().catch(() => ({}))) as InstagramMediaResponse;

    if (!containerResponse.ok || !container.id) {
      return {
        success: false,
        errorMessage:
          container.error?.message ??
          `Instagram respondeu ${containerResponse.status}`,
      };
    }

    const publishResponse = await fetch(
      `https://graph.facebook.com/v19.0/${igUserId}/media_publish?access_token=${accessToken}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ creation_id: container.id }),
      },
    );

    if (!publishResponse.ok) {
      const publishBody = (await publishResponse
        .json()
        .catch(() => ({}))) as InstagramMediaResponse;
      return {
        success: false,
        errorMessage:
          publishBody.error?.message ??
          `Instagram respondeu ${publishResponse.status}`,
      };
    }

    return { success: true };
  }
}
