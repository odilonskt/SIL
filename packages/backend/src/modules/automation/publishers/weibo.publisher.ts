import { Injectable } from '@nestjs/common';
import { assertSafeEgressUrl } from '../../shared/http/egress-guard';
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
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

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
      const blob = await this.fetchPublicImage(payload.imageUrl);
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

  /**
   * Imagem do post (#28): a URL vem do usuário e o conteúdo vai para o post dele no Weibo, então buscar um endereço
   * interno (ex.: o metadata da nuvem) vazaria o conteúdo. Só https público, sem redirecionamento, `image/*` e até
   * 5 MiB; qualquer outra coisa publica sem imagem.
   */
  private async fetchPublicImage(imageUrl: string): Promise<Blob | null> {
    try {
      await assertSafeEgressUrl(imageUrl);
    } catch {
      return null;
    }
    const image = await safeFetch(imageUrl, {
      redirect: 'manual',
      egress: 'public-only',
      maxBytes: MAX_IMAGE_BYTES + 65_536,
    });
    const contentType = image?.headers?.get('content-type') ?? '';
    if (!image?.ok || !contentType.startsWith('image/')) {
      return null;
    }
    if (Number(image.headers.get('content-length') ?? 0) > MAX_IMAGE_BYTES || !image.body) {
      return null;
    }
    // Lê em fluxo e para no limite: sem content-length, `blob()` leria tudo para a memória antes de medir.
    const chunks: BlobPart[] = [];
    let total = 0;
    const reader = image.body.getReader();
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) {
          break;
        }
        total += value.byteLength;
        if (total > MAX_IMAGE_BYTES) {
          await reader.cancel();
          return null;
        }
        chunks.push(value);
      }
    } catch {
      return null;
    }
    return new Blob(chunks, { type: contentType });
  }
}
