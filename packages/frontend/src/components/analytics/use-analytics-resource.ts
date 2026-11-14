import { useEffect, useState } from "react";

export type Resource<T> =
  | { readonly status: "loading" }
  | { readonly status: "error"; readonly retry: () => void }
  | { readonly status: "ready"; readonly data: T };

type Settled<T> = { readonly key: string; readonly data?: T; readonly failed?: boolean };

/**
 * Busca um recurso e refaz a busca quando `key` muda ou quando `retry` é chamado.
 * "Carregando" é derivado (resultado guardado de outra chave), sem setState síncrono no efeito.
 * `load` precisa ser estável (useCallback) e `key` deve identificar os parâmetros dele.
 */
export function useAnalyticsResource<T>(load: () => Promise<T>, key: string): Resource<T> {
  const [settled, setSettled] = useState<Settled<T>>({ key: "" });
  const [attempt, setAttempt] = useState(0);
  const fullKey = `${key}#${attempt}`;

  useEffect(() => {
    let cancelled = false;
    load()
      .then((data) => {
        if (!cancelled) {
          setSettled({ key: fullKey, data });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setSettled({ key: fullKey, failed: true });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [load, fullKey]);

  if (settled.key !== fullKey) {
    return { status: "loading" };
  }
  if (settled.failed || settled.data === undefined) {
    return { status: "error", retry: () => setAttempt((n) => n + 1) };
  }
  return { status: "ready", data: settled.data };
}
