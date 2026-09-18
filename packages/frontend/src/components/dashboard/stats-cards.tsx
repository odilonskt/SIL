"use client";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import api from "@/lib/api";
import { Eye, Package, Star, ThumbsUp, TrendingUp, Users } from "lucide-react";
import { useEffect, useState } from "react";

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

  useEffect(() => {
    api
      .get<DashboardStatsResponse>("/analytics/dashboard")
      .then((response) => setTotals(response.data.totals))
      .catch(() => {
        // Mantém os cards em estado de carregamento — sem dado real, não há
        // fallback fabricado a mostrar.
      });
  }, []);

  const stats = totals
    ? [
        {
          title: "Total de Feedback",
          value: formatCompact(totals.feedbacks),
          icon: Star,
          color: "text-yellow-600",
          bgColor: "bg-yellow-50 dark:bg-yellow-900/20",
        },
        {
          title: "Usuários Ativos",
          value: formatCompact(totals.activeUsers),
          icon: Users,
          color: "text-blue-600",
          bgColor: "bg-blue-50 dark:bg-blue-900/20",
        },
        {
          title: "Produtos",
          value: formatCompact(totals.products),
          icon: Package,
          color: "text-green-600",
          bgColor: "bg-green-50 dark:bg-green-900/20",
        },
        {
          title: "Nota Média",
          value:
            totals.averageRating !== null
              ? `${totals.averageRating.toFixed(1)} / 5`
              : "—",
          icon: TrendingUp,
          color: "text-purple-600",
          bgColor: "bg-purple-50 dark:bg-purple-900/20",
        },
        {
          title: "Visualizações",
          value: formatCompact(totals.views),
          icon: Eye,
          color: "text-red-600",
          bgColor: "bg-red-50 dark:bg-red-900/20",
        },
        {
          title: "Likes",
          value: formatCompact(totals.likes),
          icon: ThumbsUp,
          color: "text-pink-600",
          bgColor: "bg-pink-50 dark:bg-pink-900/20",
        },
      ]
    : [];

  return (
    <section
      aria-label="Estatísticas do sistema"
      className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4"
    >
      {!totals
        ? Array.from({ length: 6 }).map((_, index) => (
            <Card key={index} className="overflow-hidden rounded-3xl border-0 shadow-sm">
              <CardContent className="pt-6">
                <div className="h-16 animate-pulse rounded-2xl bg-muted" />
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
                  <div className="text-2xl font-bold">{stat.value}</div>
                </CardContent>
              </Card>
            );
          })}
    </section>
  );
}
