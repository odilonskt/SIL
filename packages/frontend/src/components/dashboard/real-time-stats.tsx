"use client";

import { useEffect, useState } from "react";

import { TrendingUp, Link2, Mouse, Zap } from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
      <Alert variant="destructive">
        <AlertTitle>Erro ao carregar métricas</AlertTitle>
        <AlertDescription>{error}</AlertDescription>
      </Alert>
    );
  }

  if (isLoading || !stats) {
    return (
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <Card key={i}>
            <CardHeader className="pb-3">
              <Skeleton className="h-5 w-24" />
            </CardHeader>
            <CardContent>
              <Skeleton className="h-9 w-16" />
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
    },
    {
      label: "Total de Cliques",
      value: stats.totalClicks,
      icon: Mouse,
    },
    {
      label: "Campanhas",
      value: stats.totalCampaigns,
      icon: Zap,
    },
    {
      label: "Campanhas Ativas",
      value: stats.activeCampaigns,
      icon: TrendingUp,
    },
  ];

  return (
    <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
      {metrics.map((metric) => {
        const Icon = metric.icon;

        return (
          <Card key={metric.label}>
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <CardTitle className="text-sm font-medium">{metric.label}</CardTitle>
                <Icon className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
              </div>
            </CardHeader>

            <CardContent className="space-y-2">
              <div className="text-3xl font-semibold">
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
