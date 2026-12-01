"use client";

import { useCallback, useEffect, useState } from "react";

import { Eye, Package, Star, ThumbsUp, TrendingUp, Users } from "lucide-react";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { LoadError } from "@/components/ui/load-error";
import { Skeleton } from "@/components/ui/skeleton";
import api from "@/lib/api";

interface DashboardTotals {
  users: number;
  activeUsers: number;
  products: number;
  feedbacks: number;
  categories: number;
  likes: number;
  views: number;
  averageRating: number | null;
}

interface DashboardStatsResponse {
  totals: DashboardTotals;
}

function formatCompact(value: number): string {
  return new Intl.NumberFormat("pt-BR", { notation: "compact" }).format(value);
}

export function StatsCards() {
  const [totals, setTotals] = useState<DashboardTotals | null>(null);
  const [hasError, setHasError] = useState(false);

  // Sem dado real não há fallback fabricado: falha vira erro com retry, não esqueleto eterno.
  const load = useCallback(() => {
    setHasError(false);
    api
      .get<DashboardStatsResponse>("/analytics/dashboard")
      .then((response) => setTotals(response.data.totals))
      .catch(() => setHasError(true));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const stats = totals
    ? [
        {
          title: "Total de Feedback",
          value: formatCompact(totals.feedbacks),
          icon: Star,
          color: "text-chart-4",
          bgColor: "bg-chart-4/10",
        },
        {
          title: "Usuários Ativos",
          value: formatCompact(totals.activeUsers),
          icon: Users,
          color: "text-chart-2",
          bgColor: "bg-chart-2/10",
        },
        {
          title: "Produtos",
          value: formatCompact(totals.products),
          icon: Package,
          color: "text-chart-3",
          bgColor: "bg-chart-3/10",
        },
        {
          title: "Nota Média",
          value: totals.averageRating !== null ? `${totals.averageRating.toFixed(1)} / 5` : "—",
          icon: TrendingUp,
          color: "text-chart-5",
          bgColor: "bg-chart-5/10",
        },
        {
          title: "Visualizações",
          value: formatCompact(totals.views),
          icon: Eye,
          color: "text-chart-1",
          bgColor: "bg-chart-1/10",
        },
        {
          title: "Likes",
          value: formatCompact(totals.likes),
          icon: ThumbsUp,
          // Só 5 tokens de gráfico (chart-1..5) pra 6 cards — reaproveita
          // chart-4 aqui em vez de usar "destructive" (semântica de erro)
          // pra uma métrica positiva.
          color: "text-chart-4",
          bgColor: "bg-chart-4/10",
        },
      ]
    : [];

  if (hasError) {
    return (
      <section aria-label="Estatísticas do sistema">
        <LoadError message="Não foi possível carregar as estatísticas." onRetry={load} />
      </section>
    );
  }

  return (
    <section
      aria-label="Estatísticas do sistema"
      className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4"
    >
      {!totals
        ? Array.from({ length: 6 }).map((_, index) => (
            <Card key={index} className="overflow-hidden rounded-3xl border-0 shadow-sm">
              <CardContent className="pt-6">
                <Skeleton className="h-16 rounded-2xl" />
              </CardContent>
            </Card>
          ))
        : stats.map((stat) => {
            const Icon = stat.icon;
            return (
              <Card
                key={stat.title}
                className="overflow-hidden rounded-3xl border-0 shadow-sm transition-shadow duration-300 hover:shadow-md"
              >
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                  <CardTitle className="text-sm font-medium text-muted-foreground">
                    {stat.title}
                  </CardTitle>
                  <div className={`rounded-2xl p-2 ${stat.bgColor}`}>
                    <Icon className={`h-4 w-4 ${stat.color}`} />
                  </div>
                </CardHeader>
                <CardContent>
                  <div className="text-3xl font-semibold leading-tight tracking-tight sm:text-[40px] sm:leading-[44px]">{stat.value}</div>
                </CardContent>
              </Card>
            );
          })}
    </section>
  );
}
