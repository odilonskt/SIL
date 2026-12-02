import { ZapiChannelAuth, ZapiCredential } from './zapi.types';

/** Formatos aceitos. O id do canal é o id (UUID) do usuário dono da sessão; o servidor o define, nunca o cliente. */
export const CHANNEL_ID_PATTERN = /^[A-Za-z0-9-]{8,64}$/;
/**
 * Grupo do WhatsApp com ou sem `@g.us`: `120363...` (atual) ou `<telefone>-<timestamp>` (grupos antigos, com hífen).
 * Pessoa, LID, canal e lista ficam de fora.
 */
export const GROUP_ID_PATTERN = /^\d{5,40}(-\d{5,20})?(@g\.us)?$/;
const GROUP_SERVER = '@g.us';

export function isValidChannelAuth(auth: ZapiChannelAuth): boolean {
  return CHANNEL_ID_PATTERN.test(String(auth.channelId));
}

/** Forma canônica `<dígitos>@g.us` do id do grupo; `null` se não for um grupo. Única porta de entrada do id. */
export function canonicalGroupId(input: unknown): string | null {
  if (typeof input !== 'string' || !GROUP_ID_PATTERN.test(input)) {
    return null;
  }
  return input.endsWith(GROUP_SERVER) ? input : `${input}${GROUP_SERVER}`;
}

export function isValidCredential(value: Partial<ZapiCredential> | null): value is ZapiCredential {
  return (
    value !== null &&
    isValidChannelAuth(value as ZapiChannelAuth) &&
    canonicalGroupId(value.groupId) === value.groupId &&
    typeof value.verifiedAt === 'string' &&
    value.verifiedAt !== ''
  );
}

/** `null` para JSON inválido ou credencial fora do formato; quem recebe trata como "credencial inválida". */
export function parseZapiCredential(json: string): ZapiCredential | null {
  try {
    const parsed = JSON.parse(json) as Partial<ZapiCredential> | null;
    return isValidCredential(parsed) ? parsed : null;
  } catch {
    return null;
  }
}
