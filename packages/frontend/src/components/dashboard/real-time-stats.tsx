"use client";

import { useEffect, useState } from "react";

import { TrendingUp, Link2, Mouse, Zap } from "lucide-react";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useAnalytics } from "@/hooks/useAnalytics";

/**
 * Componente de stats em tempo real
 * Busca dados da API e mostra métricas principais
 */
export function RealTimeStats() {
  const { stats, isLoading, error } = useAnalytics();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted) {
    return null;
  }

  if (error) {
    return (
      <Card className="border-red-200 bg-red-50 dark:border-red-900 dark:bg-red-950">
        <CardHeader>
          <CardTitle className="text-red-900 dark:text-red-50">Erro ao carregar métricas</CardTitle>
          <CardDescription className="text-red-800 dark:text-red-200">{error}</CardDescription>
        </CardHeader>
      </Card>
    );
  }

  if (isLoading || !stats) {
    return (
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <Card key={i}>
            <CardHeader className="pb-3">
              <Skeleton className="h-4 w-20" />
            </CardHeader>
            <CardContent>
              <Skeleton className="h-8 w-12" />
            </CardContent>
          </Card>
        ))}
      </div>
    );
  }

  const metrics = [
    {
      label: "Links Gerados",
      value: stats.totalLinks,
      icon: Link2,
      color: "from-blue-500 to-cyan-500",
      bgColor: "bg-blue-100 dark:bg-blue-950",
    },
    {
      label: "Total de Cliques",
      value: stats.totalClicks,
      icon: Mouse,
      color: "from-purple-500 to-pink-500",
      bgColor: "bg-purple-100 dark:bg-purple-950",
    },
    {
      label: "Campanhas",
      value: stats.totalCampaigns,
      icon: Zap,
      color: "from-orange-500 to-red-500",
      bgColor: "bg-orange-100 dark:bg-orange-950",
    },
    {
      label: "Campanhas Ativas",
      value: stats.activeCampaigns,
      icon: TrendingUp,
      color: "from-green-500 to-emerald-500",
      bgColor: "bg-green-100 dark:bg-green-950",
    },
  ];

  return (
    <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
      {metrics.map((metric) => {
        const Icon = metric.icon;

        return (
          <Card
            key={metric.label}
            className="group overflow-hidden transition-all duration-300 hover:shadow-lg hover:-translate-y-1"
          >
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <CardTitle className="text-sm font-medium">{metric.label}</CardTitle>
                <div
                  className={`${metric.bgColor} p-2 rounded-lg group-hover:scale-110 transition-transform`}
                >
                  <Icon className="h-4 w-4 text-foreground" />
                </div>
              </div>
            </CardHeader>

            <CardContent className="space-y-2">
              <div className="text-3xl font-bold">
                {stats ? metric.value.toLocaleString("pt-BR") : "-"}
              </div>

              {metric.label === "Campanhas Ativas" && stats.totalCampaigns > 0 && (
                <p className="text-xs text-muted-foreground">
                  {((stats.activeCampaigns / stats.totalCampaigns) * 100).toFixed(0)}% ativas
                </p>
              )}

              {metric.label === "Total de Cliques" && stats.totalLinks > 0 && (
                <p className="text-xs text-muted-foreground">
                  {(stats.totalClicks / stats.totalLinks).toFixed(1)} cliques/link
                </p>
              )}
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}
