import { Injectable } from '@nestjs/common';
import {
  SocialPublishPayload,
  SocialPublishResult,
  SocialPublisher,
} from './social-publisher.interface';

interface WhatsAppCredential {
  phoneNumberId: string;
  accessToken: string;
  to: string;
}

interface MetaErrorResponse {
  error?: { message?: string };
}

@Injectable()
export class WhatsAppPublisher implements SocialPublisher {
  async publish(
    credential: string,
    payload: SocialPublishPayload,
  ): Promise<SocialPublishResult> {
    const { phoneNumberId, accessToken, to } = JSON.parse(
      credential,
    ) as WhatsAppCredential;

    const response = await fetch(
      `https://graph.facebook.com/v19.0/${phoneNumberId}/messages`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          to,
          type: 'text',
          text: { body: payload.message },
        }),
      },
    );

    if (!response.ok) {
      const body = (await response
        .json()
        .catch(() => ({}))) as MetaErrorResponse;
      return {
        success: false,
        errorMessage:
          body.error?.message ?? `WhatsApp respondeu ${response.status}`,
      };
    }

    return { success: true };
  }
}
