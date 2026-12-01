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

interface NotionCredential {
  token: string;
  // ID da página do Notion que vai ser "pai" de cada página nova criada —
  // o usuário compartilha essa página com a integração dele no Notion.
  parentPageId: string;
}

interface NotionPageResponse {
  id?: string;
}

const LABEL = 'Notion';
const NOTION_API_VERSION = '2022-06-28';
const NOTION_TITLE_MAX_LENGTH = 100;

/**
 * Notion não é uma rede social com seguidores — é um workspace de páginas.
 * "Publicar" aqui cria uma página nova (via integração interna do Notion,
 * token colado pelo usuário) dentro da página-pai que ele configurou,
 * usando a API oficial de páginas.
 */
@Injectable()
export class NotionPublisher implements SocialPublisher {
  async publish(credential: string, payload: SocialPublishPayload): Promise<SocialPublishResult> {
    const cred = parseCredential<NotionCredential>(credential);
    if (!cred) {
      return invalidCredentialFailure(LABEL);
    }

    const children: Record<string, unknown>[] = [
      {
        object: 'block',
        type: 'paragraph',
        paragraph: { rich_text: [{ type: 'text', text: { content: payload.message } }] },
      },
    ];
    if (payload.imageUrl) {
      children.push({
        object: 'block',
        type: 'image',
        image: { type: 'external', external: { url: payload.imageUrl } },
      });
    }

    const response = await safeFetch('https://api.notion.com/v1/pages', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cred.token}`,
        'Notion-Version': NOTION_API_VERSION,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        parent: { type: 'page_id', page_id: cred.parentPageId },
        properties: {
          title: {
            title: [{ text: { content: payload.message.slice(0, NOTION_TITLE_MAX_LENGTH) } }],
          },
        },
        children,
      }),
    });

    if (!response) {
      return networkFailure(LABEL);
    }
    if (!response.ok) {
      return httpFailure(LABEL, response.status);
    }

    // Criar página devolve o objeto da página criada (com `id`).
    const body = await readJson<NotionPageResponse>(response);
    if (!hasId(body.id)) {
      return unconfirmedFailure(LABEL);
    }

    return { success: true };
  }
}
