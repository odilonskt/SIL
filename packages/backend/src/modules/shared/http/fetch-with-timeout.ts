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

import { markOutboundCall } from './outbound-call-tracker';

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

export async function fetchWithTimeout(
  input: string | URL,
  init?: RequestInit,
  timeoutMs?: number,
): Promise<Response> {
  markOutboundCall();
  const effectiveTimeoutMs = timeoutMs ?? configuredTimeoutMs ?? DEFAULT_FETCH_TIMEOUT_MS;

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

  try {
    return await Promise.race([fetch(input, { ...init, signal }), abortRejection]);
  } finally {
    clearTimeout(timer);
  }
}
