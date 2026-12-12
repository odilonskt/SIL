import { Injectable } from '@nestjs/common';
import { toDataURL } from 'qrcode';
import { safeFetch } from '../../automation/publishers/publisher-errors';
import { ZapiGateway } from '../domain/zapi.ports';
import {
  ZapiChannelAuth,
  ZapiChannelStatus,
  ZapiCredential,
  ZapiGroup,
  ZapiResult,
} from '../domain/zapi.types';
import { BaileysSessionManager, NotConnectedError } from './baileys-session.manager';

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
// Só nomes de host públicos: o servidor baixa a imagem, então localhost e IP literal (rede interna) ficam de fora.
// A regex só barra o óbvio; o IP é validado na conexão por `egress: 'public-only'` (anti-rebinding, #808).
const FORBIDDEN_HOST =
  /^(localhost|\[.*\]|\d{1,3}(\.\d{1,3}){3})$|\.(local|internal|localdomain)$/i;

/** Id de grupo do WhatsApp: `1203...@g.us`; o cliente pode informar só a parte numérica. */
const toGroupJid = (groupId: string) => (groupId.includes('@') ? groupId : `${groupId}@g.us`);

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
  const response = await safeFetch(parsed, {
    egress: 'public-only',
    redirect: 'manual',
    maxBytes: MAX_IMAGE_BYTES,
  });
  if (!response?.ok || !response.headers.get('content-type')?.startsWith('image/')) {
    return null;
  }
  try {
    return Buffer.from(await response.arrayBuffer());
  } catch {
    // Corpo acima do teto (ResponseTooLargeError) ou conexão cortada: sem imagem, o envio segue só com texto.
    return null;
  }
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

  async listGroups(auth: ZapiChannelAuth): Promise<ZapiResult<ZapiGroup[]>> {
    try {
      return { ok: true, data: await this.sessions.groups(auth.channelId) };
    } catch (error) {
      return {
        ok: false,
        reason: error instanceof NotConnectedError ? 'not_connected' : 'unexpected',
      };
    }
  }

  async sendToGroup(
    credential: ZapiCredential,
    message: { text: string; imageUrl?: string },
  ): Promise<ZapiResult<{ messageId: string }>> {
    try {
      const image = message.imageUrl ? await downloadImage(message.imageUrl) : null;
      const content = image ? { image, caption: message.text } : { text: message.text };
      const messageId = await this.sessions.send(
        credential.channelId,
        toGroupJid(credential.groupId),
        content,
      );
      return { ok: true, data: { messageId } };
    } catch (error) {
      return {
        ok: false,
        reason: error instanceof NotConnectedError ? 'not_connected' : 'unexpected',
      };
    }
  }
}
