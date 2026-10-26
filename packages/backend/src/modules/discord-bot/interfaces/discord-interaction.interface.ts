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
  member?: { user: { id: string } };
  user?: { id: string };
}

export function getDiscordUserId(interaction: DiscordInteraction): string | undefined {
  return interaction.member?.user.id ?? interaction.user?.id;
}
