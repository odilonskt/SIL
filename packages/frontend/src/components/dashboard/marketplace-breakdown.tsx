"use client";

import { useState, useEffect } from "react";

import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from "recharts";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useAnalytics } from "@/hooks/useAnalytics";

/**
 * Gráfico de cliques por marketplace
 * Mostra a performance de cada marketplace
 */
export function MarketplaceBreakdown() {
  const { clicksByMarketplace, isLoading } = useAnalytics();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted) {
    return null;
  }

  if (isLoading) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Cliques por Marketplace</CardTitle>
          <CardDescription>Distribuição de cliques entre marketplaces</CardDescription>
        </CardHeader>
        <CardContent>
          <Skeleton className="h-80 w-full" />
        </CardContent>
      </Card>
    );
  }

  if (!clicksByMarketplace || clicksByMarketplace.length === 0) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Cliques por Marketplace</CardTitle>
          <CardDescription>Nenhum clique registrado ainda</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex h-80 items-center justify-center">
            <p className="text-muted-foreground">
              Crie campanhas e gere cliques para ver a análise
            </p>
          </div>
        </CardContent>
      </Card>
    );
  }

  const data = clicksByMarketplace
    .sort((a, b) => b.clickCount - a.clickCount)
    .map((item) => ({
      marketplace: item.marketplace || "Desconhecido",
      cliques: item.clickCount,
    }));

  const colors = [
    "#3b82f6", // blue
    "#8b5cf6", // purple
    "#ec4899", // pink
    "#f59e0b", // amber
    "#10b981", // emerald
    "#06b6d4", // cyan
  ];

  return (
    <Card>
      <CardHeader>
        <CardTitle>Cliques por Marketplace</CardTitle>
        <CardDescription>Distribuição de cliques entre os marketplaces</CardDescription>
      </CardHeader>

      <CardContent>
        <ResponsiveContainer width="100%" height={300}>
          <BarChart data={data}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--muted)" />
            <XAxis dataKey="marketplace" />
            <YAxis />
            <Tooltip
              contentStyle={{
                backgroundColor: "var(--background)",
                border: "1px solid var(--border)",
                borderRadius: "8px",
              }}
              formatter={(value) => [value, "Cliques"]}
            />
            <Bar dataKey="cliques" fill="#3b82f6" radius={[8, 8, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>

        {/* Tabela de detalhes */}
        <div className="mt-6 space-y-2">
          <h4 className="font-semibold">Resumo</h4>
          <div className="space-y-2">
            {data.map((item, idx) => {
              const total = data.reduce((acc, d) => acc + d.cliques, 0);
              const percentage = ((item.cliques / total) * 100).toFixed(1);

              return (
                <div key={item.marketplace} className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 flex-1">
                    <div
                      className="h-3 w-3 rounded-full"
                      style={{ backgroundColor: colors[idx % colors.length] }}
                    />
                    <span className="text-sm font-medium flex-1">{item.marketplace}</span>
                  </div>
                  <div className="text-right">
                    <div className="text-sm font-semibold">
                      {item.cliques.toLocaleString("pt-BR")}
                    </div>
                    <div className="text-xs text-muted-foreground">{percentage}%</div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
