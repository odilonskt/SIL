/**
 * Domínio puro: quem é administrador do servidor (guild) do Discord onde o comando foi usado.
 *
 * O Discord manda em `member.permissions` o total de permissões da pessoa NO CANAL (já com sobrescritas), como
 * número decimal em string (bitfield de 64 bits, por isso `bigint`). O payload só chega aqui depois de a assinatura
 * Ed25519 ser verificada, então o valor é do Discord, não do cliente.
 * https://discord.com/developers/docs/topics/permissions
 *
 * Falha fechada: ausente, vazio, negativo, não numérico ou sem os bits certos = não é admin.
 */
const PERMISSION_ADMINISTRATOR = 1n << 3n;
const PERMISSION_MANAGE_GUILD = 1n << 5n;

/** Valor para `default_member_permissions` do slash command: o Discord esconde o comando de quem não tem. */
export const MANAGE_GUILD_PERMISSION_BITS = PERMISSION_MANAGE_GUILD.toString();

export function isGuildAdmin(permissions: string | undefined): boolean {
  if (!permissions || !/^\d+$/.test(permissions)) {
    return false;
  }
  const bits = BigInt(permissions);
  return (bits & (PERMISSION_ADMINISTRATOR | PERMISSION_MANAGE_GUILD)) !== 0n;
}
