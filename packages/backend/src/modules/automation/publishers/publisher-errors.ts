import { fetchWithTimeout } from '../../shared/http/fetch-with-timeout';
import { PublicFetchOptions, fetchPublic } from '../../shared/http/public-fetch';
import { SocialPublishResult } from './social-publisher.interface';

/** 429 e 5xx são transitórios; os demais 4xx (credencial, payload) não adianta repetir. */
export function isRetryableStatus(status: number): boolean {
  return status === 429 || status >= 500;
}

// Mensagens fixas: nunca repassam corpo de resposta nem error.message de terceiros.
export function networkFailure(label: string): SocialPublishResult {
  return { success: false, errorMessage: `Falha de rede ao contatar ${label}`, retryable: true };
}

export function invalidCredentialFailure(label: string): SocialPublishResult {
  return { success: false, errorMessage: `Credencial de ${label} inválida` };
}

export function httpFailure(label: string, status: number): SocialPublishResult {
  return {
    success: false,
    errorMessage: `${label} respondeu ${status}`,
    ...(isRetryableStatus(status) && { retryable: true }),
  };
}

export function rejectedFailure(label: string, what = 'a publicação'): SocialPublishResult {
  return { success: false, errorMessage: `${label} recusou ${what}` };
}

/**
 * 2xx sem a confirmação que a API oficial promete (ex.: HTML de gateway ou captive portal com 200): falha
 * permanente, sem retry (repetir poderia duplicar um post que talvez tenha saído).
 */
export function unconfirmedFailure(label: string): SocialPublishResult {
  return { success: false, errorMessage: `${label} não confirmou a publicação` };
}

/** `true` só para texto que é uma URL `http:` ou `https:` válida (para o resto o `fetch` lançaria). */
export function isHttpUrl(value: unknown): value is string {
  if (typeof value !== 'string') {
    return false;
  }
  try {
    return ['http:', 'https:'].includes(new URL(value).protocol);
  } catch {
    return false;
  }
}

/** Identificador de publicação presente: texto não vazio ou número (IDs de 64 bits podem vir como número). */
export function hasId(value: unknown): boolean {
  return (
    (typeof value === 'string' && value.length > 0) ||
    (typeof value === 'number' && Number.isFinite(value))
  );
}

/** `null` quando a credencial não é um JSON de objeto válido. */
export function parseCredential<T>(credential: string): T | null {
  try {
    const parsed: unknown = JSON.parse(credential);
    return parsed && typeof parsed === 'object' ? (parsed as T) : null;
  } catch {
    return null;
  }
}

/** Igual a `safeFetch`, para URL do usuário: só host público, IP validado na conexão, sem seguir redirecionamento. */
export async function safeFetchPublic(
  input: string | URL,
  init?: RequestInit,
  options?: PublicFetchOptions,
): Promise<Response | null> {
  try {
    return await fetchPublic(input, init, options);
  } catch {
    return null;
  }
}

/** `fetch` para as APIs oficiais (host fixo no código) que nunca rejeita: `null` significa erro de rede. */
export async function safeFetch(input: string | URL, init?: RequestInit): Promise<Response | null> {
  try {
    return await fetchWithTimeout(input, init);
  } catch {
    return null;
  }
}

/** Lê o corpo como JSON; `{}` (ou o fallback) se não for JSON ou se o JSON não for um objeto (`null`, número, texto). */
export async function readJson<T>(response: Response, fallback: T = {} as T): Promise<T> {
  const parsed: unknown = await response.json().catch(() => fallback);
  return parsed !== null && typeof parsed === 'object' ? (parsed as T) : fallback;
}
