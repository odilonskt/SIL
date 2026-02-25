"use client";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { BarChart3, TrendingDown, TrendingUp } from "lucide-react";
import { useState } from "react";

const data = {
  daily: {
    labels: ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"],
    values: [65, 78, 92, 81, 56, 120, 95],
    total: "587 feedbacks",
    change: "+12%",
    isPositive: true,
  },
  weekly: {
    labels: ["Sem 1", "Sem 2", "Sem 3", "Sem 4"],
    values: [320, 450, 380, 520],
    total: "1,670 feedbacks",
    change: "+8%",
    isPositive: true,
  },
  monthly: {
    labels: ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun"],
    values: [1200, 1350, 980, 1450, 1100, 1670],
    total: "7,750 feedbacks",
    change: "+15%",
    isPositive: true,
  },
};

export function FeedbackChart() {
  const [timeRange, setTimeRange] = useState<"daily" | "weekly" | "monthly">(
    "weekly"
  );
  const currentData = data[timeRange];

  const maxValue = Math.max(...currentData.values);
  const minValue = Math.min(...currentData.values);

  return (
    <Card className="border-0 shadow-sm">
      <CardHeader>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-blue-50 dark:bg-blue-900/20">
              <BarChart3 className="h-5 w-5 text-blue-600" />
            </div>
            <CardTitle>Feedback ao Longo do Tempo</CardTitle>
          </div>

          <div className="flex items-center gap-2">
            <Button
              variant={timeRange === "daily" ? "default" : "outline"}
              size="sm"
              onClick={() => setTimeRange("daily")}
              className="text-xs"
            >
              Diário
            </Button>
            <Button
              variant={timeRange === "weekly" ? "default" : "outline"}
              size="sm"
              onClick={() => setTimeRange("weekly")}
              className="text-xs"
            >
              Semanal
            </Button>
            <Button
              variant={timeRange === "monthly" ? "default" : "outline"}
              size="sm"
              onClick={() => setTimeRange("monthly")}
              className="text-xs"
            >
              Mensal
            </Button>
          </div>
        </div>
      </CardHeader>

      <CardContent>
        <div className="flex items-end justify-between mb-8">
          <div>
            <div className="text-3xl font-bold">{currentData.total}</div>
            <div
              className={`flex items-center gap-1 mt-1 text-sm ${
                currentData.isPositive ? "text-green-600" : "text-red-600"
              }`}
            >
              {currentData.isPositive ? (
                <TrendingUp className="h-4 w-4" />
              ) : (
                <TrendingDown className="h-4 w-4" />
              )}
              <span>{currentData.change} em relação ao período anterior</span>
            </div>
          </div>
        </div>

        {/* Gráfico de barras */}
        <div className="relative">
          <div className="flex items-end justify-between h-48">
            {currentData.values.map((value, index) => {
              const percentage =
                ((value - minValue) / (maxValue - minValue)) * 100;
              const height = 40 + percentage * 0.6;

              return (
                <div
                  key={index}
                  className="flex flex-col items-center flex-1 mx-1"
                >
                  <div className="text-xs text-gray-500 mb-2">
                    {currentData.labels[index]}
                  </div>
                  <div
                    className="w-full bg-gradient-to-t from-blue-600 to-blue-400 rounded-t-lg hover:opacity-90 transition-opacity cursor-pointer group relative"
                    style={{ height: `${height}%`, minHeight: "20px" }}
                  >
                    <div className="absolute -top-8 left-1/2 transform -translate-x-1/2 bg-gray-900 text-white text-xs px-2 py-1 rounded opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap">
                      {value} feedbacks
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Linha de grade */}
          <div className="absolute top-0 left-0 right-0 h-px bg-gray-200 dark:bg-gray-800" />
          <div className="absolute top-1/4 left-0 right-0 h-px bg-gray-200 dark:bg-gray-800" />
          <div className="absolute top-1/2 left-0 right-0 h-px bg-gray-200 dark:bg-gray-800" />
          <div className="absolute top-3/4 left-0 right-0 h-px bg-gray-200 dark:bg-gray-800" />
        </div>

        {/* Legenda */}
        <div className="flex flex-wrap items-center justify-center gap-6 mt-8 pt-6 border-t">
          <div className="flex items-center gap-2">
            <div className="h-3 w-3 rounded-full bg-blue-500" />
            <span className="text-sm text-gray-600 dark:text-gray-400">
              Feedbacks recebidos
            </span>
          </div>
          <div className="flex items-center gap-2">
            <div className="h-3 w-3 rounded-full bg-green-500" />
            <span className="text-sm text-gray-600 dark:text-gray-400">
              Meta do período
            </span>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
