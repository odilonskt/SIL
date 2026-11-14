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

/** Flags da mensagem de resposta. EPHEMERAL: só quem chamou o comando vê a resposta (não aparece no canal). */
export enum DiscordMessageFlags {
  EPHEMERAL = 1 << 6,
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
  // Em servidor: vem em `member.user`, e `member.permissions` é o total de permissões da pessoa no canal (string
  // decimal de um bitfield de 64 bits). Em DM: vem em `user`, sem `member`.
  member?: { user: { id: string }; permissions?: string };
  user?: { id: string };
}

export function getDiscordUserId(interaction: DiscordInteraction): string | undefined {
  return interaction.member?.user.id ?? interaction.user?.id;
}
