import { useCallback, useEffect, useRef } from "react";

/**
 * Só a requisição mais recente vale. Cada `start()` aborta a anterior, se ainda estiver em andamento, e devolve
 * um `AbortController` novo; ao desmontar, a última também é abortada.
 *
 * Passe `controller.signal` ao `api.get` e confira `signal.aborted` depois de cada `await`: assim digitar rápido,
 * trocar de página ou limpar o campo nunca deixa uma resposta antiga sobrescrever a mais nova, e a chamada
 * obsoleta é cancelada em vez de terminar à toa.
 */
export function useLatestRequest(): () => AbortController {
  const latest = useRef<AbortController | null>(null);

  useEffect(
    () => () => {
      latest.current?.abort();
    },
    []
  );

  return useCallback(() => {
    latest.current?.abort();
    const controller = new AbortController();
    latest.current = controller;
    return controller;
  }, []);
}
