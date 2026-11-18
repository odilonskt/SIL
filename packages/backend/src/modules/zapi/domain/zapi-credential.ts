import { ZapiCredential, ZapiInstanceAuth } from './zapi.types';

/**
 * Formatos aceitos. Id da instância e token entram no CAMINHO da URL da Z-API, então só alfanumérico: sem `/`, `.`
 * ou `?`, ninguém redireciona a chamada. Única definição: DTOs e cliente HTTP importam daqui.
 */
export const INSTANCE_ID_PATTERN = /^[A-Za-z0-9]{8,64}$/;
export const CLIENT_TOKEN_PATTERN = /^[A-Za-z0-9_-]{8,128}$/;
export const GROUP_ID_PATTERN = /^\d{5,30}(-\d{5,30})?-group$/;

export function isValidInstanceAuth(auth: ZapiInstanceAuth): boolean {
  return (
    INSTANCE_ID_PATTERN.test(String(auth.instanceId)) &&
    INSTANCE_ID_PATTERN.test(String(auth.token)) &&
    CLIENT_TOKEN_PATTERN.test(String(auth.clientToken))
  );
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
    isValidInstanceAuth(value as ZapiInstanceAuth) &&
    isValidGroupId(value.groupId) &&
    typeof value.botPhone === 'string' &&
    value.botPhone !== ''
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
