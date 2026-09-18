import { Injectable } from '@nestjs/common';
import {
  SocialPublishPayload,
  SocialPublishResult,
  SocialPublisher,
} from './social-publisher.interface';

interface VkCredential {
  accessToken: string;
  // ID do mural onde postar (perfil ou comunidade). Se omitido, o próprio
  // VK usa o dono do access_token.
  ownerId?: string;
}

interface VkResponse {
  response?: { post_id: number };
  error?: { error_msg?: string; error_code?: number };
}

const VK_API_VERSION = '5.199';

@Injectable()
export class VkPublisher implements SocialPublisher {
  async publish(credential: string, payload: SocialPublishPayload): Promise<SocialPublishResult> {
    const cred = JSON.parse(credential) as VkCredential;

    const params = new URLSearchParams({
      access_token: cred.accessToken,
      v: VK_API_VERSION,
      message: payload.message,
    });
    if (cred.ownerId) {
      params.set('owner_id', cred.ownerId);
    }
    // wall.post só aceita anexos de foto já enviados pelo próprio VK (um
    // ID de attachment tipo "photo-123_456"), obtidos por um fluxo de
    // upload em três chamadas (getWallUploadServer → upload → saveWallPhoto)
    // — não dá pra anexar uma URL de imagem qualquer direto, então por ora
    // publicamos só o texto, como já acontece no publisher do X.

    const response = await fetch('https://api.vk.com/method/wall.post', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: params,
    });

    const body = (await response.json().catch(() => ({}))) as VkResponse;
    if (!body.response?.post_id) {
      return {
        success: false,
        errorMessage: body.error?.error_msg ?? `VK respondeu ${response.status}`,
      };
    }

    return { success: true };
  }
}
