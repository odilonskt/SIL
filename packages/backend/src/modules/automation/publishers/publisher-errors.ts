import { fetchWithTimeout } from '../../shared/http/fetch-with-timeout';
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

/** `null` quando a credencial não é um JSON de objeto válido. */
export function parseCredential<T>(credential: string): T | null {
  try {
    const parsed: unknown = JSON.parse(credential);
    return parsed && typeof parsed === 'object' ? (parsed as T) : null;
  } catch {
    return null;
  }
}

/** `fetch` que nunca rejeita: `null` significa erro de rede. */
export async function safeFetch(input: string | URL, init?: RequestInit): Promise<Response | null> {
  try {
    return await fetchWithTimeout(input, init);
  } catch {
    return null;
  }
}

/** Lê o corpo como JSON; `{}` (ou o fallback) se não for JSON. */
export async function readJson<T>(response: Response, fallback: T = {} as T): Promise<T> {
  return (await response.json().catch(() => fallback)) as T;
}
