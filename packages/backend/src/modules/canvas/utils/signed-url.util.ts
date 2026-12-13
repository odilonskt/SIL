import { createHmac } from 'crypto';
import { timingSafeStringEqual } from '../../shared/crypto/timing-safe-equal';
import { CANVAS_UPLOAD_URL_TTL_SECONDS } from '../canvas.constants';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DIGITS = /^\d{1,12}$/;
const HEX = /^[0-9a-f]{64}$/;

export function signUpload(secret: string, id: string, expires: number): string {
  return createHmac('sha256', secret).update(`${id}.${expires}`).digest('hex');
}

/** Valida formato, validade e assinatura sem tocar banco ou disco. Devolve segundos restantes ou null. */
export function verifyUploadLink(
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
  if (remaining <= 0 || remaining > CANVAS_UPLOAD_URL_TTL_SECONDS) return null;
  return timingSafeStringEqual(signUpload(secret, id, exp), signature) ? remaining : null;
}
