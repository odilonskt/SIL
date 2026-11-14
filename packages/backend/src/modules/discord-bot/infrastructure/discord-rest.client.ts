import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { fetchWithTimeout } from '../../shared/http/fetch-with-timeout';
import { MANAGE_GUILD_PERMISSION_BITS } from '../domain/guild-admin.policy';

const DISCORD_API_BASE = 'https://discord.com/api/v10';

// type: 1 = CHAT_INPUT (slash command); type: 3 = STRING option.
const COMMANDS = [
  {
    name: 'logs',
    description: 'Mostra os últimos disparos de automação (sucesso/falha por canal)',
    type: 1,
    // O Discord esconde o comando de quem não tem Gerenciar Servidor (administradores têm todas as permissões).
    // Quem decide é o serviço (`isGuildAdmin`); isto é só a vitrine, e o dono do servidor pode reconfigurar.
    default_member_permissions: MANAGE_GUILD_PERMISSION_BITS,
  },
  {
    name: 'vincular',
    description: 'Conecta esta conta do Discord à sua conta na plataforma',
    type: 1,
    options: [
      {
        name: 'codigo',
        description: 'Código gerado em Configurações no painel',
        type: 3,
        required: true,
      },
    ],
  },
] as const;

/**
 * Client fino pra API REST do Discord — só o registro dos slash commands.
 * Responder a uma interação não passa por aqui: a resposta síncrona vai
 * direto no corpo do POST que o Discord manda (ver DiscordBotController).
 */
@Injectable()
export class DiscordRestClient {
  private readonly logger = new Logger(DiscordRestClient.name);

  constructor(private readonly config: ConfigService) {}

  /**
   * Registra (ou atualiza, se já existir com o mesmo nome) os comandos
   * globais do bot. Idempotente — chamado no boot do módulo, sem precisar
   * de script manual.
   */
  async registerCommands(): Promise<void> {
    const token = this.config.get<string>('DISCORD_BOT_TOKEN');
    const applicationId = this.config.get<string>('DISCORD_APPLICATION_ID');

    if (!token || !applicationId) {
      this.logger.warn(
        'DISCORD_BOT_TOKEN/DISCORD_APPLICATION_ID não configurados — slash commands não registrados.',
      );
      return;
    }

    const response = await fetchWithTimeout(
      `${DISCORD_API_BASE}/applications/${applicationId}/commands`,
      {
        method: 'PUT',
        headers: {
          Authorization: `Bot ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(COMMANDS),
      },
    );

    if (!response.ok) {
      const body = await response.text().catch(() => '');
      this.logger.error(`Falha ao registrar slash commands do Discord: ${response.status} ${body}`);
      return;
    }

    this.logger.log('Slash commands do Discord registrados: /logs, /vincular');
  }
}
