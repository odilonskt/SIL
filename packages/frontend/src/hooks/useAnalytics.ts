import { useCallback, useEffect, useState } from "react";

import api from "@/lib/api";
import { getApiErrorMessage } from "@/lib/errors";

export interface UserStats {
  totalLinks: number;
  totalClicks: number;
  totalCampaigns: number;
  activeCampaigns: number;
}

export interface ClicksByMarketplace {
  marketplace: string;
  clickCount: number;
}

export interface TopProduct {
  productId: string;
  clickCount: number;
}

interface AnalyticsState {
  stats: UserStats | null;
  clicksByMarketplace: ClicksByMarketplace[] | null;
  topProducts: TopProduct[] | null;
  isLoading: boolean;
  error: string | null;
}

const initialState: AnalyticsState = {
  stats: null,
  clicksByMarketplace: null,
  topProducts: null,
  isLoading: false,
  error: null,
};

/**
 * Hook para buscar dados de analytics do usuário
 * Integra com GET /analytics/stats, /analytics/clicks-by-marketplace, /analytics/top-products
 */
export function useAnalytics() {
  const [state, setState] = useState<AnalyticsState>(initialState);

  const fetchAnalytics = useCallback(async () => {
    setState((prev) => ({ ...prev, isLoading: true, error: null }));

    try {
      const [statsRes, clicksRes, topRes] = await Promise.all([
        api.get<UserStats>("/analytics/stats"),
        api.get<ClicksByMarketplace[]>("/analytics/clicks-by-marketplace"),
        api.get<TopProduct[]>("/analytics/top-products"),
      ]);

      setState({
        stats: statsRes.data,
        clicksByMarketplace: clicksRes.data,
        topProducts: topRes.data,
        isLoading: false,
        error: null,
      });
    } catch (err) {
      setState((prev) => ({
        ...prev,
        isLoading: false,
        error: getApiErrorMessage(err, "Erro ao carregar analytics"),
      }));
    }
  }, []);

  useEffect(() => {
    fetchAnalytics();
    // Atualizar a cada 30 segundos
    const interval = setInterval(fetchAnalytics, 30000);
    return () => clearInterval(interval);
  }, [fetchAnalytics]);

  return {
    ...state,
    refetch: fetchAnalytics,
  };
}
