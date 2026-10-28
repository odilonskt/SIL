import { Injectable } from '@nestjs/common';
import {
  httpFailure,
  invalidCredentialFailure,
  networkFailure,
  parseCredential,
  readJson,
  rejectedFailure,
  safeFetch,
} from './publisher-errors';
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
}

const LABEL = 'VK';
const VK_API_VERSION = '5.199';

@Injectable()
export class VkPublisher implements SocialPublisher {
  async publish(credential: string, payload: SocialPublishPayload): Promise<SocialPublishResult> {
    const cred = parseCredential<VkCredential>(credential);
    if (!cred) {
      return invalidCredentialFailure(LABEL);
    }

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

    const response = await safeFetch('https://api.vk.com/method/wall.post', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: params,
    });
    if (!response) {
      return networkFailure(LABEL);
    }

    const body = await readJson<VkResponse>(response);
    if (!body.response?.post_id) {
      // A VK devolve erro de aplicação com HTTP 200: sem post_id, é falha permanente.
      return response.ok ? rejectedFailure(LABEL) : httpFailure(LABEL, response.status);
    }

    return { success: true };
  }
}
