import { createHash, randomBytes } from 'crypto';
import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { SalesPostsService } from '../../automation/sales-posts.service';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { canReadAutomationLogsViaBot } from '../domain/automation-log-access.policy';
import { isGuildAdmin } from '../domain/guild-admin.policy';
import { DiscordRestClient } from '../infrastructure/discord-rest.client';
import {
  DiscordInteraction,
  DiscordInteractionResponseType,
  DiscordMessageFlags,
  getDiscordUserId,
} from '../interfaces/discord-interaction.interface';

const LINK_CODE_TTL_MS = 15 * 60 * 1000;
const LOGS_LIMIT = 10;
const GUILD_ADMIN_ONLY_MSG = 'Só administradores do servidor podem usar este comando.';

export interface DiscordMessageResponse {
  type: DiscordInteractionResponseType.CHANNEL_MESSAGE_WITH_SOURCE;
  data: { content: string; flags: DiscordMessageFlags.EPHEMERAL };
}

@Injectable()
export class DiscordBotService implements OnModuleInit {
  private readonly logger = new Logger(DiscordBotService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly salesPosts: SalesPostsService,
    private readonly discordRest: DiscordRestClient,
  ) {}

  async onModuleInit(): Promise<void> {
    await this.discordRest.registerCommands();
  }

  /** Gera o código usado em "/vincular codigo:<code>", a partir das Configurações. */
  async createLinkCode(userId: string): Promise<string> {
    const rawCode = randomBytes(16).toString('hex');
    const expiresAt = new Date(Date.now() + LINK_CODE_TTL_MS);

    await this.prisma.$transaction([
      this.prisma.discordLinkCode.deleteMany({ where: { userId } }),
      this.prisma.discordLinkCode.create({
        data: { userId, codeHash: this.hashCode(rawCode), expiresAt },
      }),
    ]);

    return rawCode;
  }

  async isLinked(userId: string): Promise<boolean> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { discordUserId: true },
    });
    return Boolean(user?.discordUserId);
  }

  async unlink(userId: string): Promise<void> {
    await this.prisma.user.updateMany({ where: { id: userId }, data: { discordUserId: null } });
  }

  /** Despacha uma interação de slash command já com assinatura verificada pelo controller. */
  async handleCommand(interaction: DiscordInteraction): Promise<DiscordMessageResponse> {
    const discordUserId = getDiscordUserId(interaction);
    if (!discordUserId) {
      return this.reply('Não consegui identificar quem está chamando este comando.');
    }

    switch (interaction.data?.name) {
      case 'vincular':
        return this.handleVincular(discordUserId, interaction.data.options);
      case 'logs':
        return this.handleLogs(discordUserId, interaction.member);
      default:
        return this.reply('Comando não reconhecido.');
    }
  }

  private async handleVincular(
    discordUserId: string,
    options: { name: string; value: string }[] | undefined,
  ): Promise<DiscordMessageResponse> {
    const rawCode = options?.find((option) => option.name === 'codigo')?.value;
    if (!rawCode) {
      return this.reply('Use: /vincular codigo:<código gerado em Configurações>');
    }

    const linkCode = await this.prisma.discordLinkCode.findUnique({
      where: { codeHash: this.hashCode(rawCode) },
      select: { id: true, userId: true, expiresAt: true, usedAt: true },
    });

    if (!linkCode || linkCode.usedAt || linkCode.expiresAt < new Date()) {
      return this.reply('Código inválido ou expirado. Gere um novo em Configurações.');
    }

    const existingOwner = await this.prisma.user.findUnique({
      where: { discordUserId },
      select: { id: true },
    });
    if (existingOwner && existingOwner.id !== linkCode.userId) {
      return this.reply(
        'Esta conta do Discord já está vinculada a outra conta da plataforma. Desvincule antes em Configurações.',
      );
    }

    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: linkCode.userId },
        data: { discordUserId },
      }),
      this.prisma.discordLinkCode.update({
        where: { id: linkCode.id },
        data: { usedAt: new Date() },
      }),
      this.prisma.auditLog.create({
        data: {
          action: 'DISCORD_LINKED',
          entity: 'User',
          entityId: linkCode.userId,
          userId: linkCode.userId,
        },
      }),
    ]);

    return this.reply('Conta conectada! Use /logs pra ver os últimos disparos de automação.');
  }

  private async handleLogs(
    discordUserId: string,
    member: DiscordInteraction['member'],
  ): Promise<DiscordMessageResponse> {
    // Em servidor, só administrador (Administrador ou Gerenciar Servidor) usa o comando, e isso vale ANTES de
    // consultar a conta: quem não é admin recebe a mesma resposta, tenha ou não conta vinculada. Em DM não há
    // servidor (`member` ausente) e a resposta já é só da pessoa. A regra por papel da plataforma abaixo continua
    // valendo nos dois casos: as duas condições são necessárias.
    if (member && !isGuildAdmin(member.permissions)) {
      return this.reply(GUILD_ADMIN_ONLY_MSG);
    }

    const user = await this.prisma.user.findUnique({
      where: { discordUserId },
      select: { role: true },
    });

    // 404 funcional (mensagem genérica) tanto pra quem não vinculou conta
    // quanto pra quem vinculou mas não tem o papel certo — não confirma
    // pra quem está no Discord que uma conta da plataforma existe ligada
    // a esse ID, muito menos qual o papel dela.
    if (!user || !canReadAutomationLogsViaBot(user.role)) {
      return this.reply(
        'Conecte uma conta com acesso de staff primeiro (/vincular), ou você não tem permissão pra ver os logs.',
      );
    }

    const logs = await this.salesPosts.findAllLogsForAdmin();
    return this.reply(this.formatLogsSummary(logs));
  }

  private formatLogsSummary(
    logs: Awaited<ReturnType<SalesPostsService['findAllLogsForAdmin']>>,
  ): string {
    if (logs.length === 0) {
      return 'Nenhum disparo de automação registrado ainda.';
    }

    const tally = logs.reduce<Record<string, number>>((acc, log) => {
      acc[log.status] = (acc[log.status] ?? 0) + 1;
      return acc;
    }, {});
    const tallyLine = Object.entries(tally)
      .map(([status, count]) => `${status}: ${count}`)
      .join(' · ');

    const lines = logs.slice(0, LOGS_LIMIT).map((log) => {
      const when = log.sentAt ? new Date(log.sentAt).toLocaleString('pt-BR') : '—';
      return `• [${log.status}] ${log.connection.platform} — ${when}${log.errorMessage ? ` (${log.errorMessage})` : ''}`;
    });

    return [`**Últimos disparos** (${tallyLine})`, ...lines].join('\n');
  }

  // Toda resposta do bot é privada (ephemeral): são dados da conta de quem chamou (vínculo, logs de disparo) e
  // nenhuma precisa aparecer para o canal inteiro.
  private reply(content: string): DiscordMessageResponse {
    return {
      type: DiscordInteractionResponseType.CHANNEL_MESSAGE_WITH_SOURCE,
      data: { content, flags: DiscordMessageFlags.EPHEMERAL },
    };
  }

  private hashCode(code: string): string {
    return createHash('sha256').update(code).digest('hex');
  }
}
