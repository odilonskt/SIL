"use client";

import { useEffect, useMemo, useState } from "react";

import { BarChart3, TrendingDown, TrendingUp } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import api from "@/lib/api";

interface FeedbackTrendPoint {
  date: string;
  count: number;
}

interface DashboardStatsResponse {
  feedbackTrend: FeedbackTrendPoint[];
}

const WEEKDAY_LABELS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

interface ChartView {
  labels: string[];
  values: number[];
  total: number;
  change: string | null;
}

function sum(points: FeedbackTrendPoint[]): number {
  return points.reduce((total, point) => total + point.count, 0);
}

function periodChange(current: number, previous: number): string | null {
  if (previous === 0) {
    return current > 0 ? "novo" : null;
  }
  const pct = Math.round(((current - previous) / previous) * 100);
  return `${pct >= 0 ? "+" : ""}${pct}%`;
}

export function FeedbackChart() {
  const [timeRange, setTimeRange] = useState<"daily" | "weekly">("weekly");
  const [trend, setTrend] = useState<FeedbackTrendPoint[] | null>(null);

  useEffect(() => {
    api
      .get<DashboardStatsResponse>("/analytics/dashboard")
      .then((response) => setTrend(response.data.feedbackTrend))
      .catch(() => {
        // Sem dado real disponível — o card fica em estado de carregamento.
      });
  }, []);

  // sonarjs/function-return-type objects to the deliberate null-vs-ChartView
  // union (the standard "no data yet" pattern) even with an explicit return
  // type annotation; the shape is intentional and type-checked, not a smell.
  // eslint-disable-next-line sonarjs/function-return-type
  const view = useMemo((): ChartView | null => {
    if (!trend || trend.length < 14) {
      return null;
    }

    if (timeRange === "daily") {
      const current = trend.slice(-7);
      const previous = trend.slice(-14, -7);
      return {
        labels: current.map((p) => WEEKDAY_LABELS[new Date(p.date).getDay()]),
        values: current.map((p) => p.count),
        total: sum(current),
        change: periodChange(sum(current), sum(previous)),
      };
    }

    // Semanal: últimos 28 dias agrupados em 4 blocos de 7.
    const last28 = trend.slice(-28);
    const weeks = [0, 1, 2, 3].map((i) => last28.slice(i * 7, i * 7 + 7));
    return {
      labels: ["Sem 1", "Sem 2", "Sem 3", "Sem 4"],
      values: weeks.map(sum),
      total: sum(last28),
      change: null,
    };
  }, [trend, timeRange]);

  const maxValue = view ? Math.max(...view.values, 1) : 1;
  const minValue = view ? Math.min(...view.values) : 0;

  return (
    <Card className="rounded-3xl border-0 shadow-sm">
      <CardHeader>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="rounded-2xl p-2 bg-primary/10">
              <BarChart3 className="h-5 w-5 text-primary" />
            </div>
            <CardTitle>Feedback ao Longo do Tempo</CardTitle>
          </div>

          <div role="group" aria-label="Selecionar período" className="flex items-center gap-2">
            <Button
              variant={timeRange === "daily" ? "default" : "outline"}
              size="sm"
              aria-pressed={timeRange === "daily"}
              onClick={() => setTimeRange("daily")}
              className="text-xs"
            >
              Diário
            </Button>
            <Button
              variant={timeRange === "weekly" ? "default" : "outline"}
              size="sm"
              aria-pressed={timeRange === "weekly"}
              onClick={() => setTimeRange("weekly")}
              className="text-xs"
            >
              Semanal
            </Button>
          </div>
        </div>
      </CardHeader>

      <CardContent>
        {!view ? (
          <div className="h-64 animate-pulse rounded-2xl bg-muted" />
        ) : (
          <>
            <div className="flex items-end justify-between mb-8">
              <div>
                <div className="text-3xl font-bold">
                  {view.total} feedback{view.total === 1 ? "" : "s"}
                </div>
                {view.change && (
                  <div
                    className={`flex items-center gap-1 mt-1 text-sm ${
                      view.change.startsWith("-") ? "text-red-600" : "text-green-600"
                    }`}
                  >
                    {view.change.startsWith("-") ? (
                      <TrendingDown className="h-4 w-4" />
                    ) : (
                      <TrendingUp className="h-4 w-4" />
                    )}
                    <span>{view.change} em relação ao período anterior</span>
                  </div>
                )}
              </div>
            </div>

            <div className="relative">
              <div className="flex items-end justify-between h-48">
                {view.values.map((value, index) => {
                  const range = maxValue - minValue;
                  const percentage = range > 0 ? ((value - minValue) / range) * 100 : 0;
                  const height = 20 + percentage * 0.8;

                  return (
                    <div key={index} className="flex flex-col items-center flex-1 mx-1">
                      <div className="text-xs text-muted-foreground mb-2">{view.labels[index]}</div>
                      <div
                        className="w-full bg-gradient-to-t from-primary to-primary/60 rounded-t-2xl hover:opacity-90 transition-opacity cursor-pointer group relative"
                        style={{ height: `${height}%`, minHeight: "4px" }}
                      >
                        <div className="absolute -top-8 left-1/2 transform -translate-x-1/2 bg-foreground text-background text-xs px-2 py-1 rounded-lg opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap">
                          {value} feedbacks
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="absolute top-0 left-0 right-0 h-px bg-border" />
              <div className="absolute top-1/4 left-0 right-0 h-px bg-border" />
              <div className="absolute top-1/2 left-0 right-0 h-px bg-border" />
              <div className="absolute top-3/4 left-0 right-0 h-px bg-border" />
            </div>

            <div className="flex flex-wrap items-center justify-center gap-6 mt-8 pt-6 border-t border-border">
              <div className="flex items-center gap-2">
                <div className="h-3 w-3 rounded-full bg-primary" />
                <span className="text-sm text-muted-foreground">Feedbacks recebidos</span>
              </div>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
