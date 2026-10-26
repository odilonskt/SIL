"use client";

import { useEffect, useState } from "react";
import {
  BarChart3,
  TrendingUp,
  Users,
  Zap,
  Clock,
  AlertCircle,
  ChevronRight,
  Sparkles,
} from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

interface DashboardMetric {
  id: string;
  label: string;
  value: string | number;
  change?: {
    value: number;
    trend: "up" | "down";
  };
  icon: typeof Zap;
  color: string;
  action?: {
    label: string;
    href: string;
  };
}

const mockMetrics: DashboardMetric[] = [
  {
    id: "campaigns",
    label: "Campanhas Ativas",
    value: 5,
    change: { value: 2, trend: "up" },
    icon: Zap,
    // to-cyan-600, não -500: ícone branco em cima do fim do gradiente
    // precisa de 3:1 (WCAG 1.4.11); cyan-500 fica em 2.43:1.
    color: "from-blue-500 to-cyan-600",
    action: { label: "Visualizar", href: "#campaigns" },
  },
  {
    id: "links",
    label: "Links Gerados",
    value: "1,248",
    change: { value: 15, trend: "up" },
    icon: TrendingUp,
    color: "from-purple-500 to-pink-500",
  },
  {
    id: "clicks",
    label: "Cliques Totais",
    value: "8,392",
    change: { value: 23, trend: "up" },
    icon: Users,
    // green-600/emerald-600, não -500: ambos ficam abaixo de 3:1 com
    // ícone branco em cima (WCAG 1.4.11).
    color: "from-green-600 to-emerald-600",
  },
  {
    id: "performance",
    label: "Taxa de Cliques",
    value: "3.2%",
    change: { value: 0.5, trend: "up" },
    icon: BarChart3,
    // from-orange-600, não -500: orange-500 fica em 2.80:1 com ícone
    // branco em cima, abaixo de 3:1 (WCAG 1.4.11).
    color: "from-orange-600 to-red-500",
  },
];

export function DynamicDashboard() {
  const [metrics, setMetrics] = useState<DashboardMetric[]>([]);
  const [animateMetrics, setAnimateMetrics] = useState(false);
  const [hoveredCard, setHoveredCard] = useState<string | null>(null);

  useEffect(() => {
    // Simula carregamento dos dados
    setMetrics(mockMetrics);
    setTimeout(() => setAnimateMetrics(true), 100);
  }, []);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-3xl font-bold tracking-tight">Dashboard</h2>
          <p className="text-sm text-muted-foreground mt-1">
            Acompanhe o desempenho das suas campanhas de afiliado
          </p>
        </div>
        <div className="hidden sm:flex items-center gap-2 text-sm">
          {/* yellow-700 no claro: yellow-500 fica em 1.92:1 contra o fundo
              branco, abaixo do 3:1 de ícone (WCAG 1.4.11); no escuro já
              passava (10.32:1), então mantém. */}
          <Sparkles className="w-4 h-4 text-yellow-700 dark:text-yellow-500" />
          <span>Atualizado em tempo real</span>
        </div>
      </div>

      {/* Metrics Grid */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        {metrics.map((metric, index) => {
          const Icon = metric.icon;
          const isHovered = hoveredCard === metric.id;

          return (
            <Card
              key={metric.id}
              className="group relative overflow-hidden transition-all duration-300 hover:shadow-lg hover:-translate-y-1 cursor-pointer"
              onMouseEnter={() => setHoveredCard(metric.id)}
              onMouseLeave={() => setHoveredCard(null)}
            >
              {/* Animated Background Gradient */}
              <div
                className={`absolute inset-0 opacity-0 group-hover:opacity-10 transition-opacity duration-300 bg-gradient-to-br ${metric.color}`}
              />

              <CardHeader className="pb-3">
                <div className="flex items-start justify-between">
                  <div
                    className={`p-2.5 rounded-lg bg-gradient-to-br ${metric.color} text-white transition-transform duration-300 ${
                      isHovered ? "scale-110 rotate-12" : "scale-100"
                    }`}
                  >
                    <Icon className="w-5 h-5" />
                  </div>
                  {metric.change && (
                    <div
                      className={`flex items-center gap-1 text-xs font-semibold transition-all duration-300 ${
                        metric.change.trend === "up"
                          ? "text-green-600 bg-green-50 dark:bg-green-950"
                          : "text-red-600 bg-red-50 dark:bg-red-950"
                      } px-2 py-1 rounded-full`}
                    >
                      {metric.change.trend === "up" ? "↑" : "↓"}
                      {metric.change.value}%
                    </div>
                  )}
                </div>
                <CardTitle className="text-base mt-2">{metric.label}</CardTitle>
              </CardHeader>

              <CardContent className="space-y-3">
                <div
                  className={`text-3xl font-bold transition-all duration-300 ${
                    animateMetrics ? "opacity-100" : "opacity-0"
                  }`}
                >
                  {metric.value}
                </div>

                {metric.action && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="w-full justify-between text-xs opacity-0 group-hover:opacity-100 transition-opacity duration-300"
                  >
                    {metric.action.label}
                    <ChevronRight className="w-3 h-3" />
                  </Button>
                )}
              </CardContent>

              {/* Animated Border */}
              <div
                className={`absolute inset-0 rounded-lg border border-transparent bg-gradient-to-r from-primary/0 via-primary/20 to-primary/0 opacity-0 group-hover:opacity-100 transition-opacity duration-300 pointer-events-none`}
              />
            </Card>
          );
        })}
      </div>

      {/* Quick Actions */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Sparkles className="w-5 h-5" />
            Ações Rápidas
          </CardTitle>
          <CardDescription>Acesso direto aos recursos mais usados</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid gap-2 md:grid-cols-2 lg:grid-cols-4">
            {[
              {
                label: "Criar Campanha",
                icon: Zap,
                color: "bg-blue-500",
                description: "Iniciar nova automação",
              },
              {
                label: "Conectar Canal",
                icon: Users,
                color: "bg-purple-500",
                description: "Adicionar Telegram ou Discord",
              },
              {
                label: "Ver Analytics",
                icon: BarChart3,
                // -600, não -500: ícone branco em cima precisa de 3:1 (WCAG 1.4.11).
                color: "bg-green-600",
                description: "Acompanhar desempenho",
              },
              {
                label: "Gerenciar Links",
                icon: TrendingUp,
                color: "bg-orange-600",
                description: "Editar links de afiliado",
              },
            ].map((action) => {
              const Icon = action.icon;
              return (
                <button
                  key={action.label}
                  className="group flex flex-col items-start gap-2 p-4 rounded-lg border border-muted hover:border-primary/30 hover:bg-muted/50 transition-all duration-300 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                >
                  <div
                    className={`${action.color} p-2 rounded-md text-white group-hover:scale-110 transition-transform duration-300`}
                  >
                    <Icon className="w-4 h-4" />
                  </div>
                  <div>
                    <p className="font-medium text-sm">{action.label}</p>
                    <p className="text-xs text-muted-foreground">{action.description}</p>
                  </div>
                </button>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* Alert/Notice */}
      <Card className="border-amber-200 bg-amber-50 dark:border-amber-900 dark:bg-amber-950">
        <CardHeader className="pb-3">
          <div className="flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-amber-600 dark:text-amber-400 flex-shrink-0 mt-0.5" />
            <div className="flex-1">
              <CardTitle className="text-base text-amber-950 dark:text-amber-50">
                Dica: Maximize Seus Cliques
              </CardTitle>
              <p className="text-sm text-amber-900 dark:text-amber-200 mt-1">
                Use templates de alta conversão e agende suas publicações nos horários de pico
                (9h, 15h e 21h). Veja nossos insights sobre melhor performance.
              </p>
            </div>
          </div>
        </CardHeader>
      </Card>
    </div>
  );
}
