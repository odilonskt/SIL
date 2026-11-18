import { Injectable } from '@nestjs/common';
import { readJson, safeFetch } from '../../automation/publishers/publisher-errors';
import { digitsOnly } from '../domain/zapi-credential';
import { ZapiGateway } from '../domain/zapi.ports';
import {
  ZapiChannelAuth,
  ZapiChannelStatus,
  ZapiCredential,
  ZapiResult,
} from '../domain/zapi.types';

/** Host fixo: nenhum dado do usuário escolhe para onde a chamada vai (sem SSRF). */
export const OMNI_BASE_URL = 'https://api.omni.z-api.io';
const QR_CHANNEL_TYPE = 'Z_API_WHATSAPP';

type Failure = {
  ok: false;
  reason: 'network' | 'unauthorized' | 'not_found' | 'not_connected' | 'http';
  status?: number;
};

const IMAGE_DATA_URL = /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/]+=*$/;
const RAW_BASE64 = /^[A-Za-z0-9+/]{100,}=*$/;

/**
 * O valor vai direto para um `<img src>` no navegador: só aceita imagem PNG/JPEG em base64, nunca outro esquema.
 * O Omni pode mandar o data URL pronto ou só o base64.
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

/** Falha tipada a partir da resposta HTTP (ou da falta dela). Nunca repassa o corpo, só o `subCode` fixo do Omni. */
async function failureOf(response: Response | null): Promise<Failure> {
  if (!response) {
    return { ok: false, reason: 'network' };
  }
  const { status } = response;
  if (status === 401 || status === 403) {
    return { ok: false, reason: 'unauthorized', status };
  }
  if (status === 404) {
    return { ok: false, reason: 'not_found', status };
  }
  if (status === 422) {
    // Canal desconectado: a mensagem não saiu e não fica guardada. Os demais 422 são regra de envio.
    const body = await readJson<{ subCode?: unknown }>(response);
    return {
      ok: false,
      reason: body.subCode === 'CHANNEL_DISCONNECTED' ? 'not_connected' : 'http',
      status,
    };
  }
  return { ok: false, reason: 'http', status };
}

/** Adaptador HTTP da porta `ZapiGateway` para o Omni Z-API (https://developer.omni.z-api.io). */
@Injectable()
export class ZapiHttpGateway extends ZapiGateway {
  async channelStatus(auth: ZapiChannelAuth): Promise<ZapiResult<ZapiChannelStatus>> {
    const response = await this.call(auth, '');
    if (!response?.ok) {
      return failureOf(response);
    }
    const body = await readJson<{
      type?: unknown;
      whatsappConnected?: unknown;
      phoneConnected?: unknown;
      phoneNumberConnected?: unknown;
    }>(response);
    return {
      ok: true,
      data: {
        // Conectado = o WhatsApp do canal está pareado e o celular responde.
        connected: body.whatsappConnected === true && body.phoneConnected !== false,
        phone: digitsOnly(body.phoneNumberConnected),
        isQrWhatsapp: body.type === QR_CHANNEL_TYPE,
      },
    };
  }

  async pairingQr(auth: ZapiChannelAuth): Promise<ZapiResult<{ imageDataUrl: string | null }>> {
    const response = await this.call(auth, '/zapi/qr-code/image');
    if (!response?.ok) {
      return failureOf(response);
    }
    const body = await readJson<{ qrcode?: unknown; connected?: unknown }>(response);
    if (body.connected === true) {
      return { ok: true, data: { imageDataUrl: null } };
    }
    const imageDataUrl = toImageDataUrl(body.qrcode);
    return imageDataUrl
      ? { ok: true, data: { imageDataUrl } }
      : { ok: false, reason: 'unexpected' };
  }

  async sendToGroup(
    credential: ZapiCredential,
    message: { text: string; imageUrl?: string },
  ): Promise<ZapiResult<{ messageId: string }>> {
    const content = message.imageUrl
      ? { type: 'IMAGE', attachments: [{ url: message.imageUrl, caption: message.text }] }
      : { type: 'TEXT', body: { message: message.text } };
    const response = await this.call(credential, '/messages', {
      method: 'POST',
      body: JSON.stringify({ recipient: { identifier: credential.groupId }, content }),
    });
    if (!response?.ok) {
      return failureOf(response);
    }
    // Id de mensagem na resposta = o Omni aceitou o envio. HTML de gateway com 200 não tem.
    const { messageId } = await readJson<{ messageId?: unknown }>(response);
    return typeof messageId === 'string' && messageId
      ? { ok: true, data: { messageId } }
      : { ok: false, reason: 'unexpected' };
  }

  private call(
    auth: ZapiChannelAuth,
    path: string,
    init: RequestInit = {},
  ): Promise<Response | null> {
    return safeFetch(`${OMNI_BASE_URL}/v1/channels/${encodeURIComponent(auth.channelId)}${path}`, {
      ...init,
      headers: { Authorization: `Bearer ${auth.secretKey}`, 'Content-Type': 'application/json' },
    });
  }
}
