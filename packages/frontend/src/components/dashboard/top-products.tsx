"use client";

import { useState, useEffect } from "react";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useAnalytics } from "@/hooks/useAnalytics";

/**
 * Top 10 produtos mais clicados
 */
export function TopProducts() {
  const { topProducts, isLoading } = useAnalytics();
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
          <CardTitle>Top Produtos</CardTitle>
          <CardDescription>Produtos mais clicados</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="space-y-2">
            {Array.from({ length: 5 }).map((_, i) => (
              <Skeleton key={i} className="h-12 w-full" />
            ))}
          </div>
        </CardContent>
      </Card>
    );
  }

  if (!topProducts || topProducts.length === 0) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Top Produtos</CardTitle>
          <CardDescription>Nenhum produto clicado ainda</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex h-40 items-center justify-center">
            <p className="text-muted-foreground text-center">
              Os produtos mais clicados aparecerão aqui
            </p>
          </div>
        </CardContent>
      </Card>
    );
  }

  const total = topProducts.reduce((acc, p) => acc + p.clickCount, 0);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Top Produtos</CardTitle>
        <CardDescription>Produtos mais clicados neste mês</CardDescription>
      </CardHeader>

      <CardContent>
        <div className="space-y-4">
          {topProducts.map((product, idx) => {
            const percentage = ((product.clickCount / total) * 100).toFixed(1);

            return (
              <div
                key={product.productId}
                className="flex items-center justify-between rounded-lg bg-muted p-3"
              >
                <div className="flex items-center gap-3 flex-1">
                  <div className="flex h-8 w-8 items-center justify-center rounded-full bg-background text-sm font-medium text-foreground">
                    {idx + 1}
                  </div>

                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">
                      Produto {product.productId.slice(0, 8)}
                    </p>
                    <p className="text-xs text-muted-foreground">ID: {product.productId}</p>
                  </div>
                </div>

                <div className="text-end">
                  <span className="text-sm font-semibold">
                    {product.clickCount.toLocaleString("pt-BR")}
                  </span>
                  <p className="text-xs text-muted-foreground">{percentage}%</p>
                </div>
              </div>
            );
          })}
        </div>

        {/* Progress bars */}
        <div className="mt-6 space-y-3">
          <h4 className="text-sm font-semibold">Distribuição</h4>
          {topProducts.slice(0, 5).map((product) => {
            const percentage = ((product.clickCount / total) * 100).toFixed(0);

            return (
              <div key={product.productId}>
                <div className="flex justify-between mb-1">
                  <span className="text-xs text-muted-foreground">
                    Produto {product.productId.slice(0, 8)}
                  </span>
                  <span className="text-xs font-medium">{percentage}%</span>
                </div>
                <div className="h-2 rounded-full bg-muted overflow-hidden">
                  <div className="h-full bg-primary" style={{ width: `${percentage}%` }} />
                </div>
              </div>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}
