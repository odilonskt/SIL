import { createHmac } from 'crypto';
import { timingSafeStringEqual } from '../../shared/crypto/timing-safe-equal';
import { CANVAS_EXPORT_TTL_SECONDS } from '../canvas.constants';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DIGITS = /^\d{1,12}$/;
const HEX = /^[0-9a-f]{64}$/;

// Prefixo de domínio: a assinatura de um link de upload (mesmo segredo) nunca vale como link de exportação.
export function signExport(secret: string, id: string, expires: number): string {
  return createHmac('sha256', secret).update(`export.${id}.${expires}`).digest('hex');
}

/** Valida formato, validade e assinatura sem tocar banco ou disco. Devolve segundos restantes ou null. */
export function verifyExportLink(
  secret: string,
  id: string,
  expires: unknown,
  signature: unknown,
  nowSeconds: number = Math.floor(Date.now() / 1000),
): number | null {
  if (typeof expires !== 'string' || typeof signature !== 'string') return null;
  if (!UUID.test(id) || !DIGITS.test(expires) || !HEX.test(signature)) return null;
  const exp = Number(expires);
  const remaining = exp - nowSeconds;
  if (remaining <= 0 || remaining > CANVAS_EXPORT_TTL_SECONDS) return null;
  return timingSafeStringEqual(signExport(secret, id, exp), signature) ? remaining : null;
}
