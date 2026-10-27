import type { Config } from './config';

export class ApiError extends Error {
  constructor(
    readonly status: number | null,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export type FetchLike = typeof fetch;

export interface ApiClientOptions {
  fetchImpl?: FetchLike;
  timeoutMs?: number;
}

const DEFAULT_TIMEOUT_MS = 10_000;

const STATUS_MESSAGES: Record<number, string> = {
  401: 'Chave de API ausente ou inválida (401)',
  403: 'Acesso negado (403): o plano da conta pode não incluir acesso à API ou o limite mensal acabou',
  404: 'Recurso não encontrado (404)',
  429: 'Limite de requisições atingido (429), tente novamente em instantes',
};

/**
 * Cliente HTTP fino do backend. A chave só vai no header X-API-Key e nunca
 * aparece em mensagens de erro.
 */
export class ApiClient {
  private readonly fetchImpl: FetchLike;
  private readonly timeoutMs: number;

  constructor(
    private readonly config: Config,
    options: ApiClientOptions = {},
  ) {
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  }

  async get<T>(path: string, query: Record<string, string | number | undefined> = {}): Promise<T> {
    const url = new URL(`${this.config.apiUrl}/${path.replace(/^\/+/, '')}`);
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined && value !== '') url.searchParams.set(key, String(value));
    }

    let response: Response;
    try {
      response = await this.fetchImpl(url, {
        method: 'GET',
        headers: { 'X-API-Key': this.config.apiKey, Accept: 'application/json' },
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (error) {
      const timedOut = error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError');
      throw new ApiError(
        null,
        timedOut ? `Tempo esgotado após ${this.timeoutMs} ms` : 'Falha de rede ao chamar a API',
      );
    }

    if (!response.ok) {
      throw new ApiError(
        response.status,
        STATUS_MESSAGES[response.status] ?? `Erro da API (${response.status})`,
      );
    }
    return (await response.json()) as T;
  }
}
