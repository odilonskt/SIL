import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { fetchWithTimeout } from '../../shared/http/fetch-with-timeout';

const DISCORD_API_BASE = 'https://discord.com/api/v10';

// type: 1 = CHAT_INPUT (slash command); type: 3 = STRING option.
const COMMANDS = [
  {
    name: 'logs',
    description: 'Mostra os últimos disparos de automação (sucesso/falha por canal)',
    type: 1,
  },
  {
    name: 'conectar',
    description: 'Conecta este canal à sua conta: publicações das automações chegam aqui',
    type: 1,
    options: [
      {
        name: 'codigo',
        description: 'Código gerado no painel, em Bots',
        type: 3,
        required: true,
      },
    ],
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

    this.logger.log('Slash commands do Discord registrados: /logs, /conectar, /vincular');
  }

  /**
   * O bot da plataforma enxerga o canal? `GET /channels/{id}` com o token do bot: 200 quando ele está no servidor e vê
   * o canal; 403/404 caso contrário (o app foi instalado só com `applications.commands`, sem o bot). Falha fechada.
   * `channelId` precisa ser um snowflake já validado por quem chama (entra no caminho da URL).
   */
  async canBotAccessChannel(channelId: string): Promise<boolean> {
    const token = this.config.get<string>('DISCORD_BOT_TOKEN');
    if (!token) return false;
    try {
      const response = await fetchWithTimeout(`${DISCORD_API_BASE}/channels/${channelId}`, {
        headers: { Authorization: `Bot ${token}` },
      });
      return response.ok;
    } catch {
      // Mensagem fixa: o erro do fetch não deve chegar ao log com detalhes da requisição.
      this.logger.error('Falha de rede ao consultar o canal no Discord.');
      return false;
    }
  }
}
