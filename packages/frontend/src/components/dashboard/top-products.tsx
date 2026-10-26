"use client";

import { useState, useEffect } from "react";

import { Trophy, TrendingUp } from "lucide-react";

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
        <CardTitle className="flex items-center gap-2">
          <Trophy className="h-5 w-5 text-yellow-500" />
          Top Produtos
        </CardTitle>
        <CardDescription>Produtos mais clicados neste mês</CardDescription>
      </CardHeader>

      <CardContent>
        <div className="space-y-4">
          {topProducts.map((product, idx) => {
            const percentage = ((product.clickCount / total) * 100).toFixed(1);
            const isTopThree = idx < 3;

            return (
              <div
                key={product.productId}
                className={`flex items-center justify-between p-3 rounded-lg transition-colors ${
                  isTopThree
                    ? "bg-gradient-to-r from-yellow-50 to-orange-50 dark:from-yellow-950 dark:to-orange-950"
                    : "bg-muted"
                }`}
              >
                <div className="flex items-center gap-3 flex-1">
                  <div
                    className={`flex h-8 w-8 items-center justify-center rounded-full font-bold text-sm ${
                      isTopThree
                        ? "bg-yellow-500 text-white"
                        : "bg-muted-foreground/20 text-foreground"
                    }`}
                  >
                    {idx + 1}
                  </div>

                  <div className="flex-1">
                    <p className="font-medium text-sm truncate">
                      Produto {product.productId.slice(0, 8)}
                    </p>
                    <p className="text-xs text-muted-foreground">ID: {product.productId}</p>
                  </div>
                </div>

                <div className="text-right">
                  <div className="flex items-center gap-1">
                    <TrendingUp className="h-4 w-4 text-green-500" />
                    <span className="font-semibold text-sm">
                      {product.clickCount.toLocaleString("pt-BR")}
                    </span>
                  </div>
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
                  <div
                    className="h-full bg-gradient-to-r from-blue-500 to-cyan-500 transition-all"
                    style={{ width: `${percentage}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}
