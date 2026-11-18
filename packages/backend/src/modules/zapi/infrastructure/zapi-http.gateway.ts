import { Injectable } from '@nestjs/common';
import { readJson, safeFetch } from '../../automation/publishers/publisher-errors';
import { digitsOnly, isValidGroupId } from '../domain/zapi-credential';
import { ZapiGateway } from '../domain/zapi.ports';
import {
  PairingQr,
  ZapiCredential,
  ZapiGroupMetadata,
  ZapiGroupSummary,
  ZapiInstanceAuth,
  ZapiResult,
} from '../domain/zapi.types';

/** Host fixo: nenhum dado do usuário escolhe para onde a chamada vai (sem SSRF). */
export const ZAPI_BASE_URL = 'https://api.z-api.io';
const GROUPS_PAGE_SIZE = 50;
const GROUPS_MAX_PAGES = 10;

type Failure = { ok: false; reason: 'network' | 'unauthorized' | 'http'; status?: number };

/** Falha tipada a partir da resposta HTTP (ou da falta dela). Nunca repassa o corpo. */
function failureOf(response: Response | null): Failure {
  if (!response) {
    return { ok: false, reason: 'network' };
  }
  const unauthorized = response.status === 401 || response.status === 403;
  return { ok: false, reason: unauthorized ? 'unauthorized' : 'http', status: response.status };
}

const IMAGE_DATA_URL = /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/]+=*$/;
const RAW_BASE64 = /^[A-Za-z0-9+/]{100,}=*$/;

/**
 * O valor vai direto para um `<img src>` no navegador: só aceita imagem PNG/JPEG em base64, nunca outro esquema.
 * A Z-API pode mandar o data URL pronto ou só o base64.
 */
export function toImageDataUrl(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  if (IMAGE_DATA_URL.test(value)) {
    return value;
  }
  return RAW_BASE64.test(value) ? `data:image/png;base64,${value}` : null;
}

/** Adaptador HTTP da porta `ZapiGateway`. Endpoints: https://developer.z-api.io (instance, group, message). */
@Injectable()
export class ZapiHttpGateway extends ZapiGateway {
  async status(auth: ZapiInstanceAuth): Promise<ZapiResult<{ connected: boolean }>> {
    const response = await this.call(auth, 'status');
    if (!response?.ok) {
      return failureOf(response);
    }
    const body = await readJson<{ connected?: unknown }>(response);
    return { ok: true, data: { connected: body.connected === true } };
  }

  async device(auth: ZapiInstanceAuth): Promise<ZapiResult<{ phone: string }>> {
    const response = await this.call(auth, 'device');
    if (!response?.ok) {
      return failureOf(response);
    }
    const phone = digitsOnly((await readJson<{ phone?: unknown }>(response)).phone);
    return phone ? { ok: true, data: { phone } } : { ok: false, reason: 'unexpected' };
  }

  async pairingQr(auth: ZapiInstanceAuth): Promise<ZapiResult<PairingQr>> {
    const response = await this.call(auth, 'qr-code/image');
    if (!response?.ok) {
      return failureOf(response);
    }
    const body = await readJson<{ value?: unknown; challenge?: unknown }>(response);
    if (body.challenge !== undefined && body.challenge !== null) {
      return { ok: true, data: { kind: 'passkey' } };
    }
    const imageDataUrl = toImageDataUrl(body.value);
    return imageDataUrl
      ? { ok: true, data: { kind: 'qr', imageDataUrl } }
      : { ok: false, reason: 'unexpected' };
  }

  async listGroups(auth: ZapiInstanceAuth): Promise<ZapiResult<ZapiGroupSummary[]>> {
    const groups: ZapiGroupSummary[] = [];
    for (let page = 1; page <= GROUPS_MAX_PAGES; page += 1) {
      const response = await this.call(auth, `groups?page=${page}&pageSize=${GROUPS_PAGE_SIZE}`);
      if (!response?.ok) {
        return failureOf(response);
      }
      const body: unknown = await response.json().catch(() => null);
      if (!Array.isArray(body)) {
        return { ok: false, reason: 'unexpected' };
      }
      for (const item of body as Array<{ phone?: unknown; name?: unknown }>) {
        if (isValidGroupId(item?.phone)) {
          groups.push({ phone: item.phone, name: typeof item.name === 'string' ? item.name : '' });
        }
      }
      if (body.length < GROUPS_PAGE_SIZE) {
        break;
      }
    }
    return { ok: true, data: groups };
  }

  async groupMetadata(
    auth: ZapiInstanceAuth,
    groupId: string,
  ): Promise<ZapiResult<ZapiGroupMetadata>> {
    if (!isValidGroupId(groupId)) {
      return { ok: false, reason: 'unexpected' };
    }
    const response = await this.call(auth, `group-metadata/${groupId}`);
    if (!response?.ok) {
      return failureOf(response);
    }
    const body = await readJson<{
      phone?: unknown;
      subject?: unknown;
      adminOnlyMessage?: unknown;
      participants?: unknown;
    }>(response);
    // Sem `adminOnlyMessage` booleano a regra "só admin fala" não pode ser provada: tratar como resposta inesperada.
    if (!Array.isArray(body.participants) || typeof body.adminOnlyMessage !== 'boolean') {
      return { ok: false, reason: 'unexpected' };
    }
    return {
      ok: true,
      data: {
        phone: typeof body.phone === 'string' ? body.phone : groupId,
        subject: typeof body.subject === 'string' ? body.subject : '',
        adminOnlyMessage: body.adminOnlyMessage,
        participants: (body.participants as Array<Record<string, unknown>>).map((p) => ({
          phone: digitsOnly(p?.phone),
          isAdmin: p?.isAdmin === true,
          isSuperAdmin: p?.isSuperAdmin === true,
        })),
      },
    };
  }

  async sendToGroup(
    credential: ZapiCredential,
    message: {
      text: string;
      imageUrl?: string;
      delayMessageSeconds: number;
      delayTypingSeconds: number;
    },
  ): Promise<ZapiResult<{ messageId: string }>> {
    const common = {
      phone: credential.groupId,
      delayMessage: message.delayMessageSeconds,
      delayTyping: message.delayTypingSeconds,
    };
    const response = message.imageUrl
      ? await this.call(credential, 'send-image', {
          method: 'POST',
          body: JSON.stringify({ ...common, image: message.imageUrl, caption: message.text }),
        })
      : await this.call(credential, 'send-text', {
          method: 'POST',
          body: JSON.stringify({ ...common, message: message.text }),
        });
    if (!response?.ok) {
      return failureOf(response);
    }
    // Id de mensagem na resposta = a Z-API aceitou o envio. HTML de gateway com 200 não tem.
    const body = await readJson<{ messageId?: unknown; zaapId?: unknown }>(response);
    const id = typeof body.messageId === 'string' && body.messageId ? body.messageId : body.zaapId;
    return typeof id === 'string' && id
      ? { ok: true, data: { messageId: id } }
      : { ok: false, reason: 'unexpected' };
  }

  private call(
    auth: ZapiInstanceAuth,
    path: string,
    init: RequestInit = {},
  ): Promise<Response | null> {
    return safeFetch(`${ZAPI_BASE_URL}/instances/${auth.instanceId}/token/${auth.token}/${path}`, {
      ...init,
      headers: { 'Client-Token': auth.clientToken, 'Content-Type': 'application/json' },
    });
  }
}
