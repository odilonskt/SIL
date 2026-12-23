import { useEffect, useState } from "react";

type LoadState<T> =
  { status: "loading" } | { status: "error"; error: unknown } | { status: "ready"; data: T };

/** Uma leitura com estado e "tentar de novo". `load` precisa ter identidade estável (função do módulo). */
export function useLoad<T>(load: () => Promise<T>) {
  const [state, setState] = useState<LoadState<T>>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    load()
      .then((data) => !cancelled && setState({ status: "ready", data }))
      .catch((error: unknown) => !cancelled && setState({ status: "error", error }));
    return () => {
      cancelled = true;
    };
  }, [load, attempt]);

  /** Lê de novo mantendo os dados na tela (depois de uma ação); `retry` volta ao esqueleto. */
  const reload = () => setAttempt((n) => n + 1);

  const retry = () => {
    setState({ status: "loading" });
    reload();
  };

  return { state, retry, reload };
}
