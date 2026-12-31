// Subconjunto mínimo do payload de interação do Discord que o bot usa —
// ver https://discord.com/developers/docs/interactions/receiving-and-responding

export enum DiscordInteractionType {
  PING = 1,
  APPLICATION_COMMAND = 2,
}

export enum DiscordInteractionResponseType {
  PONG = 1,
  CHANNEL_MESSAGE_WITH_SOURCE = 4,
}

export interface DiscordCommandOption {
  name: string;
  value: string;
}

export interface DiscordInteraction {
  type: DiscordInteractionType;
  id: string;
  data?: {
    name: string;
    options?: DiscordCommandOption[];
  };
  // Em servidor: vem em `member.user`. Em DM: vem em `user`.
  // `permissions` e `app_permissions` são bitfields (texto) já calculados pelo Discord para o canal do comando.
  member?: { user: { id: string }; permissions?: string };
  user?: { id: string };
  guild_id?: string;
  channel_id?: string;
  channel?: { name?: string };
  app_permissions?: string;
}

export function getDiscordUserId(interaction: DiscordInteraction): string | undefined {
  return interaction.member?.user.id ?? interaction.user?.id;
}
