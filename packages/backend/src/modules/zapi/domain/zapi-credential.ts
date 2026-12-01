import { ZapiChannelAuth, ZapiCredential } from './zapi.types';

/** Formatos aceitos. O id do canal é o id (UUID) do usuário dono da sessão; o servidor o define, nunca o cliente. */
export const CHANNEL_ID_PATTERN = /^[A-Za-z0-9-]{8,64}$/;
/** Id de grupo do WhatsApp (`1203...@g.us`): aceita só o conjunto seguro de caracteres de um id. */
export const GROUP_ID_PATTERN = /^[A-Za-z0-9@._-]{5,100}$/;

export function isValidChannelAuth(auth: ZapiChannelAuth): boolean {
  return CHANNEL_ID_PATTERN.test(String(auth.channelId));
}

export function isValidGroupId(groupId: unknown): groupId is string {
  return typeof groupId === 'string' && GROUP_ID_PATTERN.test(groupId);
}

/** Só dígitos: telefones chegam com máscara ou `+` conforme a origem. */
export function digitsOnly(value: unknown): string {
  return typeof value === 'string' ? value.replace(/\D/g, '') : '';
}

export function isValidCredential(value: Partial<ZapiCredential> | null): value is ZapiCredential {
  return (
    value !== null &&
    isValidChannelAuth(value as ZapiChannelAuth) &&
    isValidGroupId(value.groupId) &&
    typeof value.adminDeclaredAt === 'string' &&
    value.adminDeclaredAt !== ''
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
