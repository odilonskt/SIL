/**
 * Identificador de grupo de WhatsApp (canônico: `120363430845284251@g.us`). Aceita o conjunto seguro de caracteres de
 * um id. É contrato da FONTE de mensagens, por isso mora aqui e não no módulo `zapi`.
 */
export const GROUP_ID_PATTERN = /^[A-Za-z0-9@._-]{5,100}$/;

export function isValidGroupId(groupId: unknown): groupId is string {
  return typeof groupId === 'string' && GROUP_ID_PATTERN.test(groupId);
}

/** Monitores antigos guardam `…-group`; o WhatsApp entrega `…@g.us`. É o mesmo grupo, então compara-se o núcleo. */
const GROUP_SUFFIX = /(-group|@g\.us)$/;

export function groupCore(groupId: string): string {
  return groupId.replace(GROUP_SUFFIX, '');
}

export function isSameGroup(a: string, b: string): boolean {
  return groupCore(a) === groupCore(b);
}
