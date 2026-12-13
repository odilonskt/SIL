import { createHash, randomBytes } from 'crypto';
import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { SalesPostsService } from '../../automation/sales-posts.service';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { RedisService } from '../../shared/redis/redis.service';
import { canReadAutomationLogsViaBot } from '../domain/automation-log-access.policy';
import { DiscordRestClient } from '../infrastructure/discord-rest.client';
import {
  DiscordInteraction,
  DiscordInteractionResponseType,
  getDiscordUserId,
} from '../interfaces/discord-interaction.interface';

const LINK_CODE_TTL_MS = 15 * 60 * 1000;
const LOGS_LIMIT = 10;
// Mesma trava do /confirmar do Telegram: 5 erros em 15 min travam o discordUserId por 1 hora.
const MAX_LINK_FAILURES = 5;
const ATTEMPTS_WINDOW_S = 15 * 60;
const LOCK_TTL_S = 60 * 60;
const LOCKED_MSG = 'Muitas tentativas. Tente novamente em 1 hora.';
const UNAVAILABLE_MSG = 'Serviço temporariamente indisponível. Tente novamente em instantes.';

export interface DiscordMessageResponse {
  type: DiscordInteractionResponseType.CHANNEL_MESSAGE_WITH_SOURCE;
  data: { content: string };
}

@Injectable()
export class DiscordBotService implements OnModuleInit {
  private readonly logger = new Logger(DiscordBotService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly salesPosts: SalesPostsService,
    private readonly discordRest: DiscordRestClient,
    private readonly redis: RedisService,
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
        return this.handleLogs(discordUserId);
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

    const lockKey = `discord:lock:${discordUserId}`;
    const attemptsKey = `discord:attempts:${discordUserId}`;
    try {
      // Travado: nem o código certo é consultado. Falha fechada se o Redis cair.
      if (await this.redis.client.get(lockKey)) return this.reply(LOCKED_MSG);
    } catch (err) {
      this.logger.error(`Redis indisponível no /vincular: ${(err as Error).message}`);
      return this.reply(UNAVAILABLE_MSG);
    }

    const linkCode = await this.prisma.discordLinkCode.findUnique({
      where: { codeHash: this.hashCode(rawCode) },
      select: { id: true, userId: true, expiresAt: true, usedAt: true },
    });

    if (!linkCode || linkCode.usedAt || linkCode.expiresAt < new Date()) {
      try {
        const failures = await this.redis.client.incr(attemptsKey);
        // NX: só põe TTL se não houver; todo erro repara um contador que ficou sem TTL.
        await this.redis.client.expire(attemptsKey, ATTEMPTS_WINDOW_S, 'NX');
        if (failures >= MAX_LINK_FAILURES) {
          await this.redis.client.set(lockKey, '1', 'EX', LOCK_TTL_S);
          await this.redis.client.del(attemptsKey);
        }
      } catch (err) {
        this.logger.error(
          `Redis indisponível ao contar erro de /vincular: ${(err as Error).message}`,
        );
        return this.reply(UNAVAILABLE_MSG);
      }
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

  private async handleLogs(discordUserId: string): Promise<DiscordMessageResponse> {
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
      return `• [${log.status}] ${log.connection?.platform ?? log.platform} — ${when}${log.errorMessage ? ` (${log.errorMessage})` : ''}`;
    });

    return [`**Últimos disparos** (${tallyLine})`, ...lines].join('\n');
  }

  private reply(content: string): DiscordMessageResponse {
    return { type: DiscordInteractionResponseType.CHANNEL_MESSAGE_WITH_SOURCE, data: { content } };
  }

  private hashCode(code: string): string {
    return createHash('sha256').update(code).digest('hex');
  }
}
