/**
 * Helper único para toda chamada `fetch` de saída do backend (issue #59):
 * aplica um tempo limite configurável e combina (nunca substitui) um
 * `AbortSignal` do chamador, quando houver.
 *
 * O timeout é implementado com um `setTimeout`/`AbortController` próprios em
 * vez do `AbortSignal.timeout` nativo do Node: o timer nativo de
 * `AbortSignal.timeout` não é afetado por `jest.useFakeTimers()`, o que
 * impediria o spec deste módulo (e o cenário equivalente de
 * `describePublisherContract`) de provar o abort sem esperar o tempo real.
 * `fetchWithTimeout` corre o `fetch` contra uma promise que rejeita quando o
 * signal combinado aborta, então o comportamento observável (abort em
 * `timeoutMs`, combinação com o signal do chamador) é o mesmo descrito no
 * design, só a implementação interna do temporizador muda.
 *
 * Valor padrão do timeout: configurado uma vez no bootstrap (`main.ts`) via
 * `configureFetchTimeout`, a partir de `HTTP_FETCH_TIMEOUT_MS`
 * (`config/env.schema.ts`). Função livre (sem DI), mesmo padrão já usado por
 * `applyTrustProxy`/`TRUST_PROXY_HOPS` — ver design.md de
 * `add-http-fetch-timeout`.
 */

import { EgressBlockedError, parseHttpsUrl } from './egress-guard';
import { egressTransport } from './safe-fetch';

export const DEFAULT_FETCH_TIMEOUT_MS = 15_000;

let configuredTimeoutMs: number | undefined;

/** Chamado uma única vez no bootstrap, com o valor validado de `HTTP_FETCH_TIMEOUT_MS`. */
export function configureFetchTimeout(ms: number): void {
  configuredTimeoutMs = ms;
}

type AbortSignalAny = (signals: AbortSignal[]) => AbortSignal;

/** Combina sinais num único `AbortSignal` que aborta quando qualquer um deles abortar. */
function combineSignals(signals: AbortSignal[]): AbortSignal {
  const any = (AbortSignal as unknown as { any?: AbortSignalAny }).any;
  if (typeof any === 'function') {
    return any(signals);
  }

  // Fallback defensivo: todo runtime suportado (Node >= 20) tem AbortSignal.any.
  const controller = new AbortController();
  for (const signal of signals) {
    if (signal.aborted) {
      controller.abort(signal.reason);
      break;
    }
    signal.addEventListener('abort', () => controller.abort(signal.reason), { once: true });
  }
  return controller.signal;
}

export interface FetchWithTimeoutInit extends RequestInit {
  /**
   * `'public-only'`: a URL é do usuário (ou pode ser influenciada por ele). Conecta só a IP público, validado na
   * própria conexão (anti-rebinding), nunca segue redirect, e limita o corpo a `maxBytes` (padrão 5 MiB) e o prazo
   * total ao tempo limite. Obrigatório para qualquer URL que não seja um host fixo do provedor (#808).
   * Sem a opção, a URL tem de ser `https` sem credencial (host fixo do provedor, vindo de constante do código).
   */
  egress?: 'public-only';
  maxBytes?: number;
}

/**
 * Hosts das APIs oficiais que o backend chama com URL fixa no código. `fetchWithTimeout` só aceita estes (alerta de
 * SSRF #19): URL que o usuário controla usa `egress: 'public-only'`, que resolve e valida o IP na conexão (#808).
 * Host novo de provedor entra aqui, em revisão.
 */
export const OFFICIAL_API_HOSTS: ReadonlySet<string> = new Set([
  'api.awin.com',
  'api.ebay.com',
  'api.jd.com',
  'api.line.me',
  'api.mercadolibre.com',
  'api.mercadopago.com',
  'api.notion.com',
  'api.postiz.com',
  'api.telegram.org',
  'api.twitter.com',
  'api.vk.com',
  'api.weibo.com',
  'api.weixin.qq.com',
  'api-sg.aliexpress.com',
  'app.rakuten.co.jp',
  'auth.tiktok-shops.com',
  'discord.com',
  'discordapp.com',
  'graph.facebook.com',
  'open-api.affiliate.shopee.com.br',
  'open-api.tiktokglobalshop.com',
  'openapi.etsy.com',
]);

const OFFICIAL_API_HOST_LIST: readonly string[] = [...OFFICIAL_API_HOSTS];

function assertOfficialApiUrl(url: URL): void {
  if (url.port !== '' || !OFFICIAL_API_HOSTS.has(url.hostname.toLowerCase())) {
    throw new EgressBlockedError('host fora da lista de APIs oficiais');
  }
}

/**
 * URL que vai ao `fetch`, montada com o host tirado da lista oficial (nunca o texto recebido): só path e query vêm de
 * fora, e a porta e as credenciais são descartadas. Também deixa claro ao CodeQL (SSRF) que o destino é fixo.
 */
function officialRequestUrl(url: URL): string {
  const host = OFFICIAL_API_HOST_LIST.find((h) => h === url.hostname.toLowerCase());
  if (url.port !== '' || !host) throw new EgressBlockedError('host fora da lista de APIs oficiais');
  return `https://${host}${url.pathname}${url.search}`;
}

export async function fetchWithTimeout(
  input: string | URL,
  init?: FetchWithTimeoutInit,
  timeoutMs?: number,
): Promise<Response> {
  const { egress, maxBytes, ...fetchInit } = init ?? {};
  const url = parseHttpsUrl(input);
  if (egress !== 'public-only') assertOfficialApiUrl(url);
  const effectiveTimeoutMs = timeoutMs ?? configuredTimeoutMs ?? DEFAULT_FETCH_TIMEOUT_MS;

  const timeoutController = new AbortController();
  const timer = setTimeout(() => {
    timeoutController.abort(
      new DOMException('Tempo limite da requisição excedido', 'TimeoutError'),
    );
  }, effectiveTimeoutMs);
  // Não impede o processo de encerrar enquanto o timer está pendente.
  (timer as unknown as { unref?: () => void }).unref?.();

  const signal = fetchInit.signal
    ? combineSignals([fetchInit.signal, timeoutController.signal])
    : timeoutController.signal;

  const abortRejection = new Promise<never>((_, reject) => {
    if (signal.aborted) {
      reject(signal.reason);
      return;
    }
    signal.addEventListener('abort', () => reject(signal.reason), { once: true });
  });

  // `redirect: 'manual'` explícito devolve o 3xx ao chamador; qualquer outro valor ('follow' incluso) é ignorado: o
  // helper nunca deixa o `fetch` seguir sozinho, ele mesmo revalida cada `Location` contra a lista oficial.
  const returnRedirects = fetchInit.redirect === 'manual';

  try {
    if (egress === 'public-only') {
      // O transporte próprio nunca segue redirect e valida o IP na conexão.
      return await Promise.race([
        egressTransport.fetch(url, {
          method: fetchInit.method,
          headers: fetchInit.headers,
          body: fetchInit.body as string | Uint8Array | URLSearchParams | null | undefined,
          signal,
          maxBytes,
          deadlineMs: effectiveTimeoutMs,
        }),
        abortRejection,
      ]);
    }
    let hopUrl = url;
    let hopInit: RequestInit = { ...fetchInit, signal, redirect: 'manual' };
    for (let hop = 0; ; hop++) {
      const response = await Promise.race([
        fetch(officialRequestUrl(hopUrl), hopInit),
        abortRejection,
      ]);
      if (returnRedirects || !REDIRECT_STATUSES.has(response.status)) return response;
      const location = response.headers.get('location');
      if (!location) return response;
      if (hop >= MAX_REDIRECT_HOPS) {
        throw new EgressBlockedError('redirecionamentos demais');
      }
      await response.body?.cancel().catch(() => undefined);
      const next = new URL(location, hopUrl);
      assertOfficialApiUrl(next);
      hopInit = nextHopInit(hopInit, response.status, hopUrl, next);
      hopUrl = next;
    }
  } finally {
    clearTimeout(timer);
  }
}

const MAX_REDIRECT_HOPS = 3;
const REDIRECT_STATUSES: ReadonlySet<number> = new Set([301, 302, 303, 307, 308]);

/** Regras do fetch: 303 (e 301/302 de POST) viram GET sem corpo; credencial não atravessa para outro host. */
function nextHopInit(init: RequestInit, status: number, from: URL, to: URL): RequestInit {
  const next: RequestInit = { ...init };
  const method = (init.method ?? 'GET').toUpperCase();
  if (status === 303 || ((status === 301 || status === 302) && method === 'POST')) {
    next.method = method === 'HEAD' ? 'HEAD' : 'GET';
    delete next.body;
  }
  if (from.host !== to.host && init.headers) {
    // Só content-type e accept atravessam: x-api-key, x-tts-access-token, cookie e afins ficam no host de origem.
    const original = new Headers(init.headers);
    const headers = new Headers();
    for (const name of ['content-type', 'accept']) {
      const value = original.get(name);
      if (value) headers.set(name, value);
    }
    next.headers = headers;
  }
  return next;
}
