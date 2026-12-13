import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PlanAccessService } from '../shared/plan-access/plan-access.service';
import { PrismaService } from '../shared/prisma/prisma.service';

// Formatos aceitos antes de montar qualquer URL a partir do ambiente: valor fora do formato vira "indisponível".
const TELEGRAM_USERNAME = /^[A-Za-z0-9_]{5,32}$/;
const DISCORD_APPLICATION_ID = /^\d{5,25}$/;
// Ver Canais, Enviar Mensagens e Incorporar Links: o mínimo para o bot publicar (BR-CHAN-022).
const DISCORD_BOT_PERMISSIONS = 1024 + 2048 + 16384;

export interface BotsStatus {
  telegram: {
    available: boolean;
    linked: boolean;
    botUrl: string | null;
    addToGroupUrl: string | null;
    addToChannelUrl: string | null;
  };
  discord: { available: boolean; linked: boolean; inviteUrl: string | null };
  allowOwnBot: boolean;
}

/**
 * Estado dos bots da plataforma para a tela de Bots (BR-CHAN-022): se o usuário já vinculou a conta e os links
 * públicos para adicionar cada bot. Só leitura. Nunca devolve token, segredo ou o identificador do usuário na rede.
 */
@Injectable()
export class BotsStatusService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly planAccess: PlanAccessService,
  ) {}

  async getStatus(userId: string): Promise<BotsStatus> {
    const [user, allowOwnBot] = await Promise.all([
      this.prisma.user.findUnique({
        where: { id: userId },
        select: { telegramChatId: true, discordUserId: true },
      }),
      this.planAccess.canUseOwnBot(userId),
    ]);

    const username = this.config.get<string>('TELEGRAM_BOT_USERNAME');
    const telegramOk = typeof username === 'string' && TELEGRAM_USERNAME.test(username);
    const botUrl = telegramOk ? `https://t.me/${username}` : null;
    const inviteUrl = this.discordInviteUrl();

    return {
      telegram: {
        available: telegramOk,
        linked: Boolean(user?.telegramChatId),
        botUrl,
        addToGroupUrl: botUrl ? `${botUrl}?startgroup=conectar` : null,
        addToChannelUrl: botUrl ? `${botUrl}?startchannel=conectar&admin=post_messages` : null,
      },
      discord: {
        available: inviteUrl !== null,
        linked: Boolean(user?.discordUserId),
        inviteUrl,
      },
      allowOwnBot,
    };
  }

  /** `DISCORD_INVITE_URL` (já validada como URL no env) ou o OAuth2 do aplicativo; `null` se nenhum estiver definido. */
  private discordInviteUrl(): string | null {
    const invite = this.config.get<string>('DISCORD_INVITE_URL');
    if (invite) return invite;
    const applicationId = this.config.get<string>('DISCORD_APPLICATION_ID');
    if (!applicationId || !DISCORD_APPLICATION_ID.test(applicationId)) return null;
    return `https://discord.com/oauth2/authorize?client_id=${applicationId}&scope=bot%20applications.commands&permissions=${DISCORD_BOT_PERMISSIONS}`;
  }
}
