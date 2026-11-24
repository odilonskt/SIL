/**
 * Identificador de grupo do Omni (ex.: `120363430845284251-group`). O Omni não documenta o formato: aceita o conjunto
 * seguro de caracteres de um id. É contrato da FONTE de mensagens, por isso mora aqui e não no módulo `zapi`.
 */
export const GROUP_ID_PATTERN = /^[A-Za-z0-9@._-]{5,100}$/;

export function isValidGroupId(groupId: unknown): groupId is string {
  return typeof groupId === 'string' && GROUP_ID_PATTERN.test(groupId);
}
