import { Injectable } from '@nestjs/common';
import {
  httpFailure,
  invalidCredentialFailure,
  networkFailure,
  parseCredential,
  safeFetch,
} from './publisher-errors';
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

const LABEL = 'WhatsApp';

@Injectable()
export class WhatsAppPublisher implements SocialPublisher {
  async publish(credential: string, payload: SocialPublishPayload): Promise<SocialPublishResult> {
    const cred = parseCredential<WhatsAppCredential>(credential);
    if (!cred) {
      return invalidCredentialFailure(LABEL);
    }

    const response = await safeFetch(
      `https://graph.facebook.com/v19.0/${cred.phoneNumberId}/messages`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${cred.accessToken}`,
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          to: cred.to,
          type: 'text',
          text: { body: payload.message },
        }),
      },
    );

    if (!response) {
      return networkFailure(LABEL);
    }
    if (!response.ok) {
      return httpFailure(LABEL, response.status);
    }

    return { success: true };
  }
}
