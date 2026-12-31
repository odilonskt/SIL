import { Injectable, NotFoundException, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SalesPostStatus, SocialPlatform } from '../../../generated/prisma/client';
import { CredentialCryptoService } from '../shared/crypto/credential-crypto.service';
import { PlanAccessService } from '../shared/plan-access/plan-access.service';
import { PrismaService } from '../shared/prisma/prisma.service';
import { parseCredential, readJson, safeFetch } from './publishers/publisher-errors';

const LOG_PAGE_SIZE = 100;
const MESSAGE_PREVIEW_LENGTH = 140;
const TEST_SUPPORTED: readonly SocialPlatform[] = ['TELEGRAM', 'WHATSAPP', 'DISCORD'];

const LOG_SELECT = {
  id: true,
  status: true,
  sentAt: true,
  errorMessage: true,
  connection: { select: { id: true, platform: true, label: true } },
  salesPost: { select: { id: true, message: true, createdAt: true } },
} as const;

const SUMMARY_RECENT_SCAN = 500;
// Teto de alvos lidos para somar cliques por bot: a conta fica limitada em vez de varrer o histórico inteiro.
const SUMMARY_CLICK_SCAN = 5000;
const ERROR_PREVIEW_LENGTH = 200;

export interface BotSummary {
  connection: { id: string; platform: SocialPlatform; label: string; isActive: boolean };
  sent: number;
  failed: number;
  pending: number;
  /** Cliques humanos (sem robôs) nos links dos posts deste bot, entre os criados na janela. */
  clicks: number;
  /** Percentual de enviados sobre enviados + falhas; nulo quando ainda não houve nenhum dos dois. */
  successRate: number | null;
  lastSentAt: Date | null;
  lastError: string | null;
  /** Envios seguidos que falharam, do mais recente para trás, até o primeiro enviado. 0 = o último foi enviado. */
  consecutiveFailures: number;
}

export interface BotsSummary {
  periodDays: number;
  totals: { sent: number; failed: number; pending: number; clicks: number };
  /** Consumo da cota mensal de publicações do plano (mês corrente); `limit` nulo = ilimitado. */
  usage: { used: number; limit: number | null; extra: number };
  /** Bots conectados e o teto de bots do plano (nulo = ilimitado). */
  connectionUsage: { used: number; limit: number | null };
  bots: BotSummary[];
}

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
    private readonly planAccess: PlanAccessService,
    @Optional() private readonly config?: ConfigService,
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

  /**
   * Resumo por bot dos últimos `days` dias (pela criação do post): enviados, falhas, pendentes, última publicação
   * e último erro. Só conta alvos do próprio usuário (conexão E post) e nunca seleciona credencial.
   */
  async summary(userId: string, days: number): Promise<BotsSummary> {
    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
    const where = {
      connection: { userId },
      salesPost: { userId, createdAt: { gte: since } },
    };
    const [connections, grouped, recent, usage, connectionUsage, clickTargets] = await Promise.all([
      this.prisma.socialConnection.findMany({
        where: { userId },
        orderBy: { createdAt: 'asc' },
        select: { id: true, platform: true, label: true, isActive: true },
      }),
      this.prisma.salesPostTarget.groupBy({
        by: ['connectionId', 'status'],
        where,
        _count: { _all: true },
        _max: { sentAt: true },
      }),
      this.prisma.salesPostTarget.findMany({
        where: { ...where, status: { in: ['SENT', 'FAILED'] } },
        orderBy: { id: 'desc' },
        take: SUMMARY_RECENT_SCAN,
        select: { connectionId: true, status: true, errorMessage: true },
      }),
      this.planAccess.getPublicationUsage(userId),
      this.planAccess.getConnectionUsage(userId),
      this.prisma.salesPostTarget.findMany({
        where: { ...where, clicks: { some: { isBot: false } } },
        take: SUMMARY_CLICK_SCAN,
        select: {
          connectionId: true,
          _count: { select: { clicks: { where: { isBot: false } } } },
        },
      }),
    ]);

    const clicksByConnection = new Map<string, number>();
    for (const target of clickTargets) {
      clicksByConnection.set(
        target.connectionId,
        (clicksByConnection.get(target.connectionId) ?? 0) + target._count.clicks,
      );
    }

    // `recent` vem do mais novo para o mais antigo: a corrida de falhas de cada bot é o trecho antes do 1º SENT.
    const lastError = new Map<string, string>();
    const streak = new Map<string, number>();
    const streakClosed = new Set<string>();
    for (const row of recent) {
      if (row.status === 'SENT') {
        streakClosed.add(row.connectionId);
        continue;
      }
      if (row.errorMessage && !lastError.has(row.connectionId)) {
        lastError.set(row.connectionId, row.errorMessage.slice(0, ERROR_PREVIEW_LENGTH));
      }
      if (!streakClosed.has(row.connectionId)) {
        streak.set(row.connectionId, (streak.get(row.connectionId) ?? 0) + 1);
      }
    }

    const bots = connections.map((connection): BotSummary => {
      const rows = grouped.filter((row) => row.connectionId === connection.id);
      const count = (...statuses: SalesPostStatus[]): number =>
        rows
          .filter((row) => statuses.includes(row.status))
          .reduce((total, row) => total + row._count._all, 0);
      const sent = count('SENT');
      const failed = count('FAILED');
      const lastSentAt = rows.find((row) => row.status === 'SENT')?._max.sentAt ?? null;
      return {
        connection,
        sent,
        failed,
        pending: count('DRAFT', 'SCHEDULED', 'ASSISTED'),
        clicks: clicksByConnection.get(connection.id) ?? 0,
        successRate: sent + failed === 0 ? null : Math.round((sent / (sent + failed)) * 100),
        lastSentAt,
        lastError: lastError.get(connection.id) ?? null,
        consecutiveFailures: streak.get(connection.id) ?? 0,
      };
    });

    return {
      periodDays: days,
      totals: {
        sent: bots.reduce((total, bot) => total + bot.sent, 0),
        failed: bots.reduce((total, bot) => total + bot.failed, 0),
        pending: bots.reduce((total, bot) => total + bot.pending, 0),
        clicks: bots.reduce((total, bot) => total + bot.clicks, 0),
      },
      usage,
      connectionUsage,
      bots,
    };
  }

  async testConnection(userId: string, id: string): Promise<ConnectionTestResult> {
    const connection = await this.prisma.socialConnection.findFirst({
      where: { id, userId },
      select: { platform: true, credential: true, viaPlatformBot: true },
    });
    if (!connection) {
      throw new NotFoundException('Conexão não encontrada');
    }
    // O token do SIL só vale para conexão verificada pelo /conectar (coluna), nunca pelo JSON da credencial.
    const verifiedPlatformBot = connection.viaPlatformBot === true;
    // Discord só tem teste pelo bot do SIL: webhook antigo não se confere sem publicar.
    if (
      !TEST_SUPPORTED.includes(connection.platform) ||
      (connection.platform === 'DISCORD' && !verifiedPlatformBot)
    ) {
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
    if (connection.platform === 'DISCORD') {
      return this.testDiscord(credential);
    }
    return connection.platform === 'TELEGRAM'
      ? this.testTelegram(credential, verifiedPlatformBot)
      : this.testWhatsApp(credential);
  }

  /** Só lê o canal: a permissão de enviar é conferida no /conectar e em cada envio. */
  private async testDiscord(credential: Record<string, unknown>): Promise<ConnectionTestResult> {
    const { chatId } = credential;
    const botToken = this.config?.get<string>('DISCORD_BOT_TOKEN');
    if (!botToken || typeof chatId !== 'string' || !/^\d{1,25}$/.test(chatId)) {
      return { supported: true, ok: false, message: 'Bot do Discord ou canal não configurado' };
    }
    const response = await safeFetch(`https://discord.com/api/v10/channels/${chatId}`, {
      headers: { Authorization: `Bot ${botToken}` },
    });
    if (!response) {
      return { supported: true, ok: false, message: 'Falha de rede ao contatar o Discord' };
    }
    return response.ok
      ? { supported: true, ok: true, message: 'O bot do SIL tem acesso ao canal' }
      : {
          supported: true,
          ok: false,
          message: 'O bot do SIL não acessa o canal: confira se ele continua no servidor',
        };
  }

  private async testTelegram(
    credential: Record<string, unknown>,
    verifiedPlatformBot: boolean,
  ): Promise<ConnectionTestResult> {
    const { chatId } = credential;
    // Conexão pelo bot da plataforma (BR-CHAN-019): o token vem do ambiente, não da credencial.
    const botToken =
      verifiedPlatformBot && credential.viaPlatformBot === true
        ? this.config?.get<string>('TELEGRAM_BOT_TOKEN')
        : credential.botToken;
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
