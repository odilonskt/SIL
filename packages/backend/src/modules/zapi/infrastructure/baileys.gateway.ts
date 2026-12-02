import { Injectable } from '@nestjs/common';
import { toDataURL } from 'qrcode';
import { safeFetch } from '../../automation/publishers/publisher-errors';
import { canonicalGroupId } from '../domain/zapi-credential';
import { ZapiGateway } from '../domain/zapi.ports';
import {
  ZapiChannelAuth,
  ZapiChannelStatus,
  ZapiCredential,
  ZapiFailureReason,
  ZapiGroupInfo,
  ZapiResult,
} from '../domain/zapi.types';
import { BaileysSessionManager, NotConnectedError } from './baileys-session.manager';

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
// Só nomes de host públicos: o servidor baixa a imagem, então localhost e IP literal (rede interna) ficam de fora.
// shortcut: sem checagem de DNS (rebinding); trocar por um fetch com resolução validada se a URL vier do usuário.
const FORBIDDEN_HOST =
  /^(localhost|\[.*\]|\d{1,3}(\.\d{1,3}){3})$|\.(local|internal|localdomain)$/i;

/** Falha de sessão vira `not_connected`; qualquer outra vira `unexpected`, sem detalhe de terceiro. */
const failureReason = (error: unknown): ZapiFailureReason =>
  error instanceof NotConnectedError ? 'not_connected' : 'unexpected';

async function downloadImage(url: string): Promise<Buffer | null> {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:' || FORBIDDEN_HOST.test(parsed.hostname)) {
    return null;
  }
  const response = await safeFetch(parsed);
  if (!response?.ok || !response.headers.get('content-type')?.startsWith('image/')) {
    return null;
  }
  const bytes = Buffer.from(await response.arrayBuffer());
  return bytes.length <= MAX_IMAGE_BYTES ? bytes : null;
}

/** Adaptador da porta `ZapiGateway` para o WhatsApp pelo Baileys. `channelId` é o id do usuário dono da sessão. */
@Injectable()
export class BaileysGateway extends ZapiGateway {
  constructor(private readonly sessions: BaileysSessionManager) {
    super();
  }

  async channelStatus(auth: ZapiChannelAuth): Promise<ZapiResult<ZapiChannelStatus>> {
    try {
      const { connected, phone } = await this.sessions.status(auth.channelId);
      return { ok: true, data: { connected, phone, isQrWhatsapp: true } };
    } catch {
      return { ok: false, reason: 'network' };
    }
  }

  async pairingQr(auth: ZapiChannelAuth): Promise<ZapiResult<{ imageDataUrl: string | null }>> {
    try {
      const qr = await this.sessions.qr(auth.channelId);
      return { ok: true, data: { imageDataUrl: qr ? await toDataURL(qr, { margin: 1 }) : null } };
    } catch {
      return { ok: false, reason: 'unexpected' };
    }
  }

  async groups(auth: ZapiChannelAuth): Promise<ZapiResult<ZapiGroupInfo[]>> {
    try {
      return { ok: true, data: await this.sessions.groups(auth.channelId) };
    } catch (error) {
      return { ok: false, reason: failureReason(error) };
    }
  }

  async sendToGroup(
    credential: ZapiCredential,
    message: { text: string; imageUrl?: string },
  ): Promise<ZapiResult<{ messageId: string }>> {
    const groupJid = canonicalGroupId(credential.groupId);
    if (!groupJid) {
      return { ok: false, reason: 'unexpected' };
    }
    try {
      const image = message.imageUrl ? await downloadImage(message.imageUrl) : null;
      const content = image ? { image, caption: message.text } : { text: message.text };
      const messageId = await this.sessions.send(credential.channelId, groupJid, content);
      return { ok: true, data: { messageId } };
    } catch (error) {
      return { ok: false, reason: failureReason(error) };
    }
  }
}
