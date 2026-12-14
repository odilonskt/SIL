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
  type AnalyticsDays,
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
  /** Falha de /analytics/stats (código fixo, nunca a mensagem do servidor). */
  error: string | null;
  clicksError: string | null;
  topProductsError: string | null;
  refetch: () => Promise<void>;
}

type Source = "stats" | "clicksByMarketplace" | "topProducts";

export const AnalyticsContext = createContext<AnalyticsValue | null>(null);

/** Única busca dos 3 endpoints de analytics (montagem + a cada 30 s), compartilhada por contexto. */
export function AnalyticsProvider({
  children,
  days,
}: {
  readonly children: ReactNode;
  /** Janela do período; ao mudar, busca de novo (o filtro é do backend). */
  readonly days?: AnalyticsDays;
}) {
  const [data, setData] = useState<
    Pick<AnalyticsValue, "stats" | "clicksByMarketplace" | "topProducts">
  >({ stats: null, clicksByMarketplace: null, topProducts: null });
  const [isLoading, setIsLoading] = useState(true);
  const [failed, setFailed] = useState<Record<Source, boolean>>({
    stats: false,
    clicksByMarketplace: false,
    topProducts: false,
  });
  const seq = useRef(0);
  const has = useRef<Record<Source, boolean>>({
    stats: false,
    clicksByMarketplace: false,
    topProducts: false,
  });
  const run = useRef({ cancelled: false });

  // `ctl` é por execução do efeito (StrictMode); `id` descarta resposta antiga quando poll e retry se sobrepõem.
  // Cada endpoint falha sozinho: um 500 em /stats não esconde cliques nem top produtos válidos.
  const load = useCallback(
    async (isPoll: boolean, ctl: { cancelled: boolean }) => {
      const id = ++seq.current;
      if (!isPoll) {
        setIsLoading(true);
      }
      const results = await Promise.allSettled([
        getUserStats(days),
        getClicksByMarketplace(days),
        getTopProducts(days),
      ]);
      if (ctl.cancelled || id !== seq.current) {
        return;
      }
      const keys: Source[] = ["stats", "clicksByMarketplace", "topProducts"];
      const patch: Partial<Record<Source, unknown>> = {};
      const nextFailed = {} as Record<Source, boolean>;
      keys.forEach((key, i) => {
        const r = results[i];
        if (r.status === "fulfilled") {
          patch[key] = r.value;
          has.current[key] = true;
          nextFailed[key] = false;
        } else {
          // Poll que falha com dados na tela mantém os números e tenta no próximo ciclo.
          nextFailed[key] = !(isPoll && has.current[key]);
        }
      });
      setData((prev) => ({ ...prev, ...(patch as Partial<typeof prev>) }));
      setFailed(nextFailed);
      setIsLoading(false);
    },
    [days]
  );

  useEffect(() => {
    const ctl = { cancelled: false };
    run.current = ctl;
    // Dados e marcas de sucesso são do período anterior: sem isso, uma falha em 7 dias mostraria números de 30.
    has.current = { stats: false, clicksByMarketplace: false, topProducts: false };
    setData({ stats: null, clicksByMarketplace: null, topProducts: null });
    setFailed({ stats: false, clicksByMarketplace: false, topProducts: false });
    void load(false, ctl);
    const timer = setInterval(() => void load(true, ctl), POLL_INTERVAL_MS);
    return () => {
      ctl.cancelled = true;
      clearInterval(timer);
    };
  }, [load]);

  const refetch = useCallback(() => load(false, run.current), [load]);
  const value = useMemo(() => {
    const code = (f: boolean) => (f ? "load-failed" : null);
    return {
      ...data,
      isLoading,
      error: code(failed.stats),
      clicksError: code(failed.clicksByMarketplace),
      topProductsError: code(failed.topProducts),
      refetch,
    };
  }, [data, isLoading, failed, refetch]);

  return <AnalyticsContext.Provider value={value}>{children}</AnalyticsContext.Provider>;
}
