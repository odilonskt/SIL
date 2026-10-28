"use client";

import { useCallback, useEffect, useState } from "react";

import {
  BarChart3,
  CheckCircle2,
  Clock,
  Link2,
  MousePointerClick,
  TriangleAlert,
  Zap,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import type { UserStats } from "@/hooks/useAnalytics";
import api from "@/lib/api";

interface AutomationPipelineSummary {
  scheduled: number;
  queued: number;
  published: number;
  failed: number;
}

type Source<T> = { status: "loading" } | { status: "ok"; data: T } | { status: "error" };

const LOADING = { status: "loading" } as const;
const ERROR = { status: "error" } as const;

const ERROR_MESSAGE = "Não foi possível carregar os números agora.";

interface MetricCardProps {
  label: string;
  icon: LucideIcon;
  tone: string;
  value?: number;
}

function MetricCard({ label, icon: Icon, tone, value }: Readonly<MetricCardProps>) {
  return (
    <Card role="group" aria-label={label}>
      <CardHeader className="pb-3">
        <div className={`w-fit rounded-lg p-2.5 ${tone}`}>
          <Icon className="h-5 w-5" aria-hidden="true" />
        </div>
        <CardTitle className="mt-2 text-base">{label}</CardTitle>
      </CardHeader>
      <CardContent>
        {value === undefined ? (
          <Skeleton className="h-9 w-16" />
        ) : (
          <div className="text-3xl font-bold">{value.toLocaleString("pt-BR")}</div>
        )}
      </CardContent>
    </Card>
  );
}

function LoadFailure({ onRetry }: Readonly<{ onRetry: () => void }>) {
  return (
    <Alert variant="destructive" className="flex items-center justify-between gap-4">
      <AlertDescription>{ERROR_MESSAGE}</AlertDescription>
      <Button type="button" variant="outline" size="sm" onClick={onRetry}>
        Tentar novamente
      </Button>
    </Alert>
  );
}

export function DynamicDashboard() {
  const [stats, setStats] = useState<Source<UserStats>>(LOADING);
  const [pipeline, setPipeline] = useState<Source<AutomationPipelineSummary>>(LOADING);

  const loadStats = useCallback(() => {
    setStats(LOADING);
    return api.get<UserStats>("/analytics/stats").then(
      (res) => setStats({ status: "ok", data: res.data }),
      () => setStats(ERROR)
    );
  }, []);

  const loadPipeline = useCallback(() => {
    setPipeline(LOADING);
    return api.get<AutomationPipelineSummary>("/automation/pipeline-summary").then(
      (res) => setPipeline({ status: "ok", data: res.data }),
      () => setPipeline(ERROR)
    );
  }, []);

  useEffect(() => {
    void Promise.allSettled([loadStats(), loadPipeline()]);
  }, [loadStats, loadPipeline]);

  const primary = "bg-primary/10 text-primary";
  const statsCards = [
    {
      label: "Campanhas ativas",
      icon: Zap,
      tone: primary,
      pick: (s: UserStats) => s.activeCampaigns,
    },
    { label: "Links gerados", icon: Link2, tone: primary, pick: (s: UserStats) => s.totalLinks },
    {
      label: "Cliques totais",
      icon: MousePointerClick,
      tone: primary,
      pick: (s: UserStats) => s.totalClicks,
    },
  ];
  const postCards = [
    {
      label: "Posts na fila",
      icon: Clock,
      tone: "bg-muted text-muted-foreground",
      pick: (p: AutomationPipelineSummary) => p.queued,
    },
    {
      label: "Posts publicados",
      icon: CheckCircle2,
      tone: primary,
      pick: (p: AutomationPipelineSummary) => p.published,
    },
    {
      label: "Posts com falha",
      icon: TriangleAlert,
      tone: "bg-destructive/10 text-destructive",
      pick: (p: AutomationPipelineSummary) => p.failed,
    },
  ];

  const bothFailed = stats.status === "error" && pipeline.status === "error";

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-3xl font-bold tracking-tight">Dashboard</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Acompanhe o desempenho das suas campanhas de afiliado
        </p>
      </div>

      {bothFailed ? (
        <LoadFailure
          onRetry={() => {
            void loadStats();
            void loadPipeline();
          }}
        />
      ) : (
        <>
          <div className="grid gap-4 md:grid-cols-3">
            {stats.status === "error" ? (
              <div className="md:col-span-3">
                <LoadFailure onRetry={() => void loadStats()} />
              </div>
            ) : (
              statsCards.map(({ pick, ...card }) => (
                <MetricCard
                  key={card.label}
                  {...card}
                  value={stats.status === "ok" ? pick(stats.data) : undefined}
                />
              ))
            )}
          </div>

          <div className="grid gap-4 md:grid-cols-3">
            {pipeline.status === "error" ? (
              <div className="md:col-span-3">
                <LoadFailure onRetry={() => void loadPipeline()} />
              </div>
            ) : (
              postCards.map(({ pick, ...card }) => (
                <MetricCard
                  key={card.label}
                  {...card}
                  value={pipeline.status === "ok" ? pick(pipeline.data) : undefined}
                />
              ))
            )}
          </div>
        </>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <BarChart3 className="h-5 w-5" aria-hidden="true" />
            Ações rápidas
          </CardTitle>
          <CardDescription>Acesso direto aos recursos mais usados</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid gap-2 md:grid-cols-2">
            <Link
              href="/affiliate-links"
              className="flex flex-col items-start gap-1 rounded-lg border p-4 text-sm hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              <span className="font-medium">Gerenciar links</span>
              <span className="text-xs text-muted-foreground">Editar links de afiliado</span>
            </Link>
            <Link
              href="/reports"
              className="flex flex-col items-start gap-1 rounded-lg border p-4 text-sm hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              <span className="font-medium">Ver relatórios</span>
              <span className="text-xs text-muted-foreground">Acompanhar desempenho</span>
            </Link>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
