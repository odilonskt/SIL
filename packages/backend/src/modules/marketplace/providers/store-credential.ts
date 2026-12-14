import { BadRequestException } from '@nestjs/common';
import { missingStoreKeysMessage } from '../marketplace-messages';

/**
 * Lê a credencial do usuário (JSON gravado por marketplace-credential-schema) e exige todas as chaves.
 * A mensagem é fixa: nunca inclui o valor recebido nem o motivo do parse.
 */
export function parseStoreCredential<K extends string>(
  store: string,
  credential: string | undefined,
  keys: readonly K[],
): Record<K, string> {
  const fail = () => new BadRequestException(missingStoreKeysMessage(store));
  if (!credential) throw fail();
  let parsed: unknown;
  try {
    parsed = JSON.parse(credential);
  } catch {
    throw fail();
  }
  if (typeof parsed !== 'object' || parsed === null) throw fail();
  const out = {} as Record<K, string>;
  for (const key of keys) {
    const value = (parsed as Record<string, unknown>)[key];
    if (typeof value !== 'string' || value.length === 0) throw fail();
    out[key] = value;
  }
  return out;
}
