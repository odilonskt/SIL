"use client";

import {
  createContext,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

import {
  getClicksByMarketplace,
  getTopProducts,
  getUserStats,
  type ClicksByMarketplace,
  type TopProduct,
  type UserStats,
} from "@/lib/api";

export const POLL_INTERVAL_MS = 30_000;

export interface AnalyticsValue {
  stats: UserStats | null;
  clicksByMarketplace: ClicksByMarketplace[] | null;
  topProducts: TopProduct[] | null;
  isLoading: boolean;
  error: string | null;
  refetch: () => Promise<void>;
}

export const AnalyticsContext = createContext<AnalyticsValue | null>(null);

/** Única busca dos 3 endpoints de analytics (montagem + a cada 30 s), compartilhada por contexto. */
export function AnalyticsProvider({ children }: { readonly children: ReactNode }) {
  const [data, setData] = useState<
    Pick<AnalyticsValue, "stats" | "clicksByMarketplace" | "topProducts">
  >({ stats: null, clicksByMarketplace: null, topProducts: null });
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const seq = useRef(0);
  const hasData = useRef(false);
  const run = useRef({ cancelled: false });

  // `ctl` é por execução do efeito (StrictMode); `id` descarta resposta antiga quando poll e retry se sobrepõem.
  const load = useCallback(async (isPoll: boolean, ctl: { cancelled: boolean }) => {
    const id = ++seq.current;
    if (!isPoll) {
      setIsLoading(true);
    }
    try {
      const [stats, clicksByMarketplace, topProducts] = await Promise.all([
        getUserStats(),
        getClicksByMarketplace(),
        getTopProducts(),
      ]);
      if (ctl.cancelled || id !== seq.current) {
        return;
      }
      setData({ stats, clicksByMarketplace, topProducts });
      hasData.current = true;
      setError(null);
    } catch {
      if (ctl.cancelled || id !== seq.current) {
        return;
      }
      // Poll que falha com dados na tela mantém os números e tenta no próximo ciclo.
      if (!(isPoll && hasData.current)) {
        // Código fixo, nunca a mensagem do servidor; os componentes mostram o texto traduzido.
        setError("load-failed");
      }
    } finally {
      if (!ctl.cancelled && id === seq.current) {
        setIsLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    const ctl = { cancelled: false };
    run.current = ctl;
    void load(false, ctl);
    const timer = setInterval(() => void load(true, ctl), POLL_INTERVAL_MS);
    return () => {
      ctl.cancelled = true;
      clearInterval(timer);
    };
  }, [load]);

  const refetch = useCallback(() => load(false, run.current), [load]);
  const value = useMemo(
    () => ({ ...data, isLoading, error, refetch }),
    [data, isLoading, error, refetch]
  );

  return <AnalyticsContext.Provider value={value}>{children}</AnalyticsContext.Provider>;
}
