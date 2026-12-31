import { createHash, randomBytes } from 'crypto';
import {
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SalesPostsService } from '../../automation/sales-posts.service';
import { SocialConnectionsService } from '../../automation/social-connections.service';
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
const CONNECT_CODE_TTL_S = 15 * 60;
const INVALID_CONNECT_CODE_MSG = 'Código inválido ou expirado. Gere um novo em Bots > Discord.';
// Bits de permissão do Discord.
const ADMINISTRATOR = BigInt(1) << BigInt(3);
const MANAGE_GUILD = BigInt(1) << BigInt(5);
const VIEW_CHANNEL = BigInt(1) << BigInt(10);
const SEND_MESSAGES = BigInt(1) << BigInt(11);
const EMBED_LINKS = BigInt(1) << BigInt(14);
const PUBLISH_PERMISSIONS = VIEW_CHANNEL | SEND_MESSAGES | EMBED_LINKS;
// Resposta visível só para quem chamou o comando.
const EPHEMERAL = 64;

function hasAll(bits: string | undefined, required: bigint): boolean {
  return (BigInt(bits ?? '0') & required) === required;
}

export interface DiscordMessageResponse {
  type: DiscordInteractionResponseType.CHANNEL_MESSAGE_WITH_SOURCE;
  data: { content: string; flags?: number };
}

@Injectable()
export class DiscordBotService implements OnModuleInit {
  private readonly logger = new Logger(DiscordBotService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly salesPosts: SalesPostsService,
    private readonly discordRest: DiscordRestClient,
    private readonly redis: RedisService,
    private readonly socialConnections: SocialConnectionsService,
    private readonly config: ConfigService,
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

  /** Código de uso único (15 min) que amarra o canal ao usuário que o gerou (BR-CHAN-019), e o link do bot. */
  async createConnectCode(userId: string): Promise<{ code: string; inviteUrl: string }> {
    const applicationId = this.config.get<string>('DISCORD_APPLICATION_ID');
    if (!this.config.get<string>('DISCORD_BOT_TOKEN') || !applicationId) {
      throw new ForbiddenException('Bot do Discord ainda não configurado nesta instância');
    }
    const permissions = PUBLISH_PERMISSIONS.toString();
    const inviteUrl =
      this.config.get<string>('DISCORD_INVITE_URL') ??
      `https://discord.com/oauth2/authorize?client_id=${encodeURIComponent(applicationId)}&scope=bot+applications.commands&permissions=${permissions}`;

    const code = randomBytes(16).toString('hex');
    await this.redis.client.set(this.connectKey(code), userId, 'EX', CONNECT_CODE_TTL_S);
    return { code, inviteUrl };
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
      case 'conectar':
        return this.handleConectar(discordUserId, interaction);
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

  /**
   * `/conectar` no canal do servidor: só conecta se quem chamou tem a conta vinculada, é o dono do código, gerencia o
   * servidor e o bot consegue publicar ali. O código só é gasto depois de tudo validado.
   */
  private async handleConectar(
    discordUserId: string,
    interaction: DiscordInteraction,
  ): Promise<DiscordMessageResponse> {
    const answer = (content: string): DiscordMessageResponse => ({
      type: DiscordInteractionResponseType.CHANNEL_MESSAGE_WITH_SOURCE,
      data: { content, flags: EPHEMERAL },
    });
    const code = interaction.data?.options?.find((option) => option.name === 'codigo')?.value;
    const { guild_id: guildId, channel_id: channelId, member } = interaction;
    if (!code) return answer('Use: /conectar codigo:<código gerado em Bots > Discord>');
    if (!guildId || !channelId) return answer('Use /conectar dentro de um canal do seu servidor.');

    const user = await this.prisma.user.findUnique({
      where: { discordUserId },
      select: { id: true },
    });
    if (!user) return answer('Vincule sua conta primeiro: em Bots > Discord, gere o /vincular.');

    let ownerId: string | null;
    try {
      ownerId = await this.redis.client.get(this.connectKey(code));
    } catch (err) {
      this.logger.error(`Redis indisponível no /conectar: ${(err as Error).message}`);
      return answer(UNAVAILABLE_MSG);
    }
    // Código de outra conta responde igual a código inválido: não confirma que ele existe.
    if (ownerId !== user.id) return answer(INVALID_CONNECT_CODE_MSG);
    if (!hasAll(member?.permissions, MANAGE_GUILD) && !hasAll(member?.permissions, ADMINISTRATOR)) {
      return answer('Só quem gerencia o servidor pode conectar um canal.');
    }
    // Administrador inclui as demais permissões.
    if (
      !hasAll(interaction.app_permissions, ADMINISTRATOR) &&
      !hasAll(interaction.app_permissions, PUBLISH_PERMISSIONS)
    ) {
      return answer(
        'O bot do SIL não pode publicar neste canal. Libere para ele: Ver canal, Enviar mensagens e Inserir links.',
      );
    }
    // Uso único: quem apagar a chave primeiro conecta; a segunda tentativa cai como código inválido.
    if ((await this.redis.client.del(this.connectKey(code))) === 0) {
      return answer(INVALID_CONNECT_CODE_MSG);
    }

    try {
      const label = interaction.channel?.name?.trim().slice(0, 80) || 'Discord';
      const result = await this.socialConnections.connectViaPlatformBot(
        user.id,
        'DISCORD',
        channelId,
        label,
      );
      return answer(
        result.alreadyConnected
          ? 'Este canal já está conectado à sua conta.'
          : 'Pronto! Este canal foi conectado. Escolha-o como destino nas suas automações.',
      );
    } catch (err) {
      if (err instanceof ConflictException) {
        return answer('Este canal já está conectado a outra conta.');
      }
      // Mensagem do plano (limite de conexões ou plataforma fora do plano), escrita por nós.
      if (err instanceof ForbiddenException) return answer(err.message);
      throw err;
    }
  }

  private connectKey(code: string): string {
    return `dc:connect:${this.hashCode(code)}`;
  }

  private async handleLogs(discordUserId: string): Promise<DiscordMessageResponse> {
    const user = await this.prisma.user.findUnique({
      where: { discordUserId, isActive: true },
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
