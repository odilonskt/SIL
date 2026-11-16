import { Injectable, NotFoundException } from '@nestjs/common';
import { SalesPostStatus, SocialPlatform } from '../../../generated/prisma/client';
import { CredentialCryptoService } from '../shared/crypto/credential-crypto.service';
import { PrismaService } from '../shared/prisma/prisma.service';
import { parseCredential, readJson, safeFetch } from './publishers/publisher-errors';

const LOG_PAGE_SIZE = 100;
const MESSAGE_PREVIEW_LENGTH = 140;
const TEST_SUPPORTED: readonly SocialPlatform[] = ['TELEGRAM', 'WHATSAPP'];

const LOG_SELECT = {
  id: true,
  status: true,
  sentAt: true,
  errorMessage: true,
  connection: { select: { id: true, platform: true, label: true } },
  salesPost: { select: { id: true, message: true, createdAt: true } },
} as const;

export interface ConnectionTestResult {
  supported: boolean;
  ok: boolean;
  /** Mensagem fixa nossa: nunca repassa corpo de resposta nem erro de terceiros. */
  message: string;
}

/**
 * Painel do usuário pagante: log dos envios dos próprios bots e teste de saúde da conexão. Só leituras nas APIs
 * oficiais (Telegram `getMe`/`getChatMember`, WhatsApp `GET /{phone-number-id}?fields=status`): nada é publicado.
 */
@Injectable()
export class ConnectionMonitorService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly credentialCrypto: CredentialCryptoService,
  ) {}

  async findLogs(
    userId: string,
    filters: { connectionId?: string; platform?: SocialPlatform; status?: SalesPostStatus },
  ) {
    const rows = await this.prisma.salesPostTarget.findMany({
      // Escopo pelo dono da conexão E do post: id vindo do cliente nunca amplia o acesso.
      where: {
        connection: { userId, ...(filters.platform ? { platform: filters.platform } : {}) },
        salesPost: { userId },
        ...(filters.connectionId ? { connectionId: filters.connectionId } : {}),
        ...(filters.status ? { status: filters.status } : {}),
      },
      // `id` é UUID aleatório: a ordem cronológica vem da data do post (o `id` só desempata).
      orderBy: [{ salesPost: { createdAt: 'desc' } }, { id: 'desc' }],
      take: LOG_PAGE_SIZE,
      select: LOG_SELECT,
    });
    return rows.map(({ salesPost, ...row }) => ({
      ...row,
      salesPost: {
        id: salesPost.id,
        createdAt: salesPost.createdAt,
        message:
          salesPost.message.length > MESSAGE_PREVIEW_LENGTH
            ? `${salesPost.message.slice(0, MESSAGE_PREVIEW_LENGTH - 1)}…`
            : salesPost.message,
      },
    }));
  }

  async testConnection(userId: string, id: string): Promise<ConnectionTestResult> {
    const connection = await this.prisma.socialConnection.findFirst({
      where: { id, userId },
      select: { platform: true, credential: true },
    });
    if (!connection) {
      throw new NotFoundException('Conexão não encontrada');
    }
    if (!TEST_SUPPORTED.includes(connection.platform)) {
      return {
        supported: false,
        ok: false,
        message: 'Esta plataforma não tem teste sem publicar: confira pelos logs de envio',
      };
    }
    const credential = parseCredential<Record<string, unknown>>(
      this.credentialCrypto.decrypt(connection.credential),
    );
    if (!credential) {
      return { supported: true, ok: false, message: 'Credencial salva está inválida' };
    }
    return connection.platform === 'TELEGRAM'
      ? this.testTelegram(credential)
      : this.testWhatsApp(credential);
  }

  private async testTelegram(credential: Record<string, unknown>): Promise<ConnectionTestResult> {
    const { botToken, chatId } = credential;
    if (typeof botToken !== 'string' || typeof chatId !== 'string' || !botToken || !chatId) {
      return {
        supported: true,
        ok: false,
        message: 'Credencial de Telegram sem botToken ou chatId',
      };
    }
    const base = `https://api.telegram.org/bot${botToken}`;
    const me = await safeFetch(`${base}/getMe`);
    if (!me) {
      return { supported: true, ok: false, message: 'Falha de rede ao contatar o Telegram' };
    }
    const meBody = await readJson<{ ok?: boolean; result?: { id?: number } }>(me);
    if (!me.ok || !meBody.ok || typeof meBody.result?.id !== 'number') {
      return { supported: true, ok: false, message: 'Token do bot recusado pelo Telegram' };
    }
    const member = await safeFetch(
      `${base}/getChatMember?chat_id=${encodeURIComponent(chatId)}&user_id=${meBody.result.id}`,
    );
    if (!member) {
      return { supported: true, ok: false, message: 'Falha de rede ao contatar o Telegram' };
    }
    const body = await readJson<{
      ok?: boolean;
      result?: { status?: string; can_post_messages?: boolean };
    }>(member);
    if (!member.ok || !body.ok) {
      return {
        supported: true,
        ok: false,
        message: 'Bot não encontrou o chat: confira o chatId e se o bot foi adicionado',
      };
    }
    const status = body.result?.status;
    // Canal: só administrador com `can_post_messages` publica. Grupo: membro ou administrador basta.
    if (
      status === 'creator' ||
      (status === 'administrator' && body.result?.can_post_messages !== false)
    ) {
      return { supported: true, ok: true, message: 'Bot válido e com permissão no chat' };
    }
    if (status === 'member') {
      return {
        supported: true,
        ok: false,
        message: 'Bot é só membro: em canais ele precisa ser administrador com permissão de postar',
      };
    }
    return { supported: true, ok: false, message: 'Bot sem permissão de postar neste chat' };
  }

  private async testWhatsApp(credential: Record<string, unknown>): Promise<ConnectionTestResult> {
    const { phoneNumberId, accessToken } = credential;
    if (
      typeof phoneNumberId !== 'string' ||
      typeof accessToken !== 'string' ||
      !phoneNumberId ||
      !accessToken
    ) {
      return { supported: true, ok: false, message: 'Credencial de WhatsApp incompleta' };
    }
    const response = await safeFetch(
      `https://graph.facebook.com/v19.0/${encodeURIComponent(phoneNumberId)}?fields=status`,
      { headers: { Authorization: `Bearer ${accessToken}` } },
    );
    if (!response) {
      return { supported: true, ok: false, message: 'Falha de rede ao contatar o WhatsApp' };
    }
    if (!response.ok) {
      return { supported: true, ok: false, message: 'WhatsApp recusou o token ou o número' };
    }
    const { status } = await readJson<{ status?: string }>(response);
    return status === 'CONNECTED'
      ? { supported: true, ok: true, message: 'Número conectado' }
      : { supported: true, ok: false, message: 'Número do WhatsApp não está conectado' };
  }
}
