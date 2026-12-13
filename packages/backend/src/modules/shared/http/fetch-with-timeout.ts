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

import { EgressBlockedError } from './egress-guard';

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

export function resolveFetchTimeoutMs(timeoutMs?: number): number {
  return timeoutMs ?? configuredTimeoutMs ?? DEFAULT_FETCH_TIMEOUT_MS;
}

/**
 * Hosts das APIs oficiais que o backend chama com URL fixa no código. `fetchWithTimeout` só aceita estes (alerta de
 * SSRF #19): URL que o usuário controla usa `fetchPublic` (`public-fetch.ts`), que resolve e valida o IP na conexão.
 * Host novo de provedor entra aqui, em revisão.
 */
export const OFFICIAL_API_HOSTS: ReadonlySet<string> = new Set([
  'api.awin.com',
  'api.ebay.com',
  'api.jd.com',
  'api.line.me',
  'api.mercadolibre.com',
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
  'generativelanguage.googleapis.com',
  'graph.facebook.com',
  'open-api.affiliate.shopee.com.br',
  'open-api.tiktokglobalshop.com',
  'openapi.etsy.com',
]);

function assertOfficialApiUrl(input: string | URL): void {
  let url: URL;
  try {
    url = new URL(String(input));
  } catch {
    throw new EgressBlockedError('URL inválida');
  }
  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.port !== '' ||
    !OFFICIAL_API_HOSTS.has(url.hostname.toLowerCase())
  ) {
    throw new EgressBlockedError('host fora da lista de APIs oficiais');
  }
}

export async function fetchWithTimeout(
  input: string | URL,
  init?: RequestInit,
  timeoutMs?: number,
): Promise<Response> {
  assertOfficialApiUrl(input);
  const effectiveTimeoutMs = resolveFetchTimeoutMs(timeoutMs);

  const timeoutController = new AbortController();
  const timer = setTimeout(() => {
    timeoutController.abort(
      new DOMException('Tempo limite da requisição excedido', 'TimeoutError'),
    );
  }, effectiveTimeoutMs);
  // Não impede o processo de encerrar enquanto o timer está pendente.
  (timer as unknown as { unref?: () => void }).unref?.();

  const signal = init?.signal
    ? combineSignals([init.signal, timeoutController.signal])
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
  const returnRedirects = init?.redirect === 'manual';

  try {
    let url = new URL(String(input));
    let hopInit: RequestInit = { ...init, signal, redirect: 'manual' };
    for (let hop = 0; ; hop++) {
      const response = await Promise.race([fetch(url, hopInit), abortRejection]);
      if (returnRedirects || !REDIRECT_STATUSES.has(response.status)) return response;
      const location = response.headers.get('location');
      if (!location) return response;
      if (hop >= MAX_REDIRECT_HOPS) {
        throw new EgressBlockedError('redirecionamentos demais');
      }
      await response.body?.cancel().catch(() => undefined);
      const next = new URL(location, url);
      assertOfficialApiUrl(next);
      hopInit = nextHopInit(hopInit, response.status, url, next);
      url = next;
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
