export type FetchFn = typeof fetch;

export type QueryValue = string | number | undefined;

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
  }
}

const DEFAULT_TIMEOUT_MS = 15_000;

function messageForStatus(status: number): string {
  switch (status) {
    case 401:
      return 'A chave de API foi recusada (inválida, revogada ou expirada). Gere uma nova chave no painel e atualize AFFILIATE_API_KEY.';
    case 403:
      return 'Sem acesso à API: o plano da conta não inclui API, a assinatura não está ativa ou a cota mensal de requisições do plano acabou.';
    case 404:
      return 'Recurso não encontrado.';
    case 429:
      return 'Limite de requisições por minuto atingido. Tente novamente em instantes.';
    default:
      return status >= 500
        ? `A API está indisponível no momento (HTTP ${status}). Tente novamente mais tarde.`
        : `A API recusou a requisição (HTTP ${status}).`;
  }
}

async function readApiMessage(response: Response): Promise<string | undefined> {
  try {
    const body = (await response.json()) as { message?: unknown };
    return typeof body.message === 'string' ? body.message.slice(0, 200) : undefined;
  } catch {
    return undefined;
  }
}

// Em escrita, uma falha sem resposta não diz se o post foi criado.
const UNKNOWN_WRITE_RESULT =
  'Não dá para saber se o post foi criado. Não repita: peça para a pessoa conferir em Automações, no painel.';

// Um redirecionamento não é seguido (a chave iria junto); quem configurou a URL precisa usar o endereço final.
const REDIRECT_MESSAGE =
  'A API respondeu com um redirecionamento. Use em AFFILIATE_API_URL o endereço final da API, com https.';

// Cliente fino da API pública. Não repete requisições: um 429 ou uma falha volta como erro para o assistente,
// para que um agente em loop não consuma a cota sozinho. Nenhuma mensagem inclui a chave.
export class ApiClient {
  constructor(
    private readonly baseUrl: string,
    private readonly apiKey: string,
    private readonly fetchFn: FetchFn = fetch,
    private readonly timeoutMs = DEFAULT_TIMEOUT_MS,
  ) {}

  async get<T>(path: string, query: Record<string, QueryValue> = {}): Promise<T> {
    const url = new URL(`${this.baseUrl}/${path.replace(/^\/+/, '')}`);
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined && value !== '') {
        url.searchParams.set(key, String(value));
      }
    }

    return this.send<T>(url, { method: 'GET' });
  }

  async post<T>(path: string, body: unknown): Promise<T> {
    const url = new URL(`${this.baseUrl}/${path.replace(/^\/+/, '')}`);
    return this.send<T>(url, { method: 'POST', body: JSON.stringify(body) });
  }

  private async send<T>(url: URL, init: { method: 'GET' | 'POST'; body?: string }): Promise<T> {
    const writing = init.method === 'POST';
    const contentType: Record<string, string> = writing ? { 'Content-Type': 'application/json' } : {};
    let response: Response;
    try {
      response = await this.fetchFn(url, {
        ...init,
        headers: { 'X-API-Key': this.apiKey, Accept: 'application/json', ...contentType },
        // Sem seguir redirecionamento: o fetch repassaria o X-API-Key para o outro endereço.
        redirect: 'manual',
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (error) {
      if (writing) {
        throw new ApiError(UNKNOWN_WRITE_RESULT);
      }
      const name = (error as { name?: string } | null)?.name;
      if (name === 'TimeoutError' || name === 'AbortError') {
        throw new ApiError(`A API não respondeu em ${Math.round(this.timeoutMs / 1000)}s. Tente novamente mais tarde.`);
      }
      throw new ApiError(`Não foi possível conectar à API em ${this.baseUrl}. Verifique AFFILIATE_API_URL e se o servidor está no ar.`);
    }

    if (response.status >= 300 && response.status < 400) {
      throw new ApiError(REDIRECT_MESSAGE, response.status);
    }

    if (!response.ok) {
      if (writing && response.status >= 500) {
        throw new ApiError(UNKNOWN_WRITE_RESULT, response.status);
      }
      const generic = messageForStatus(response.status);
      // No 403 a API diz qual limite barrou (plano sem API ou cota mensal), e na escrita diz o motivo da recusa
      // (texto, canal, intervalo); o texto vem do backend, não da chave.
      const detail = writing || response.status === 403 ? await readApiMessage(response) : undefined;
      throw new ApiError(detail ? `${detail}. ${generic}` : generic, response.status);
    }

    try {
      return (await response.json()) as T;
    } catch {
      throw new ApiError(writing ? UNKNOWN_WRITE_RESULT : 'A API respondeu em um formato inesperado.', response.status);
    }
  }
}
