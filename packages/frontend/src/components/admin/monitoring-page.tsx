"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";

import { AlertTriangle, CheckCircle2, OctagonAlert, RefreshCw, XCircle } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { LoadError } from "@/components/ui/load-error";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import {
  getAiMonitoring,
  getHealthMonitoring,
  type AiMonitoringSummary,
  type HealthMonitoring,
  type ServiceStatus,
} from "@/lib/api";
import { getApiErrorMessage } from "@/lib/errors";

const REFRESH_MS = 60_000;

/** Busca um bloco: mantém o dado antigo na tela durante a atualização automática. */
function useBlock<T>(fetcher: () => Promise<T>, fallbackError: string) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(true);

  const reload = useCallback(async () => {
    try {
      setData(await fetcher());
      setError("");
    } catch (err) {
      setError(getApiErrorMessage(err, fallbackError));
    } finally {
      setIsLoading(false);
    }
  }, [fetcher, fallbackError]);

  return { data, error, isLoading, reload };
}

function BlockSkeleton() {
  return (
    <div aria-hidden="true" className="space-y-3">
      <Skeleton className="h-8 w-40" />
      <Skeleton className="h-3 w-full" />
      <Skeleton className="h-5 w-2/3" />
    </div>
  );
}

function ServiceRow({ label, status }: Readonly<{ label: string; status: ServiceStatus }>) {
  const t = useTranslations("AdminMonitoring.health");
  const up = status === "up";
  const Icon = up ? CheckCircle2 : XCircle;
  return (
    <div className="flex items-center justify-between gap-3 py-2">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd
        className={`flex items-center gap-1.5 text-sm font-medium ${up ? "text-success" : "text-destructive"}`}
      >
        <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
        {up ? t("up") : t("down")}
      </dd>
    </div>
  );
}

function AiBlock({ ai }: Readonly<{ ai: AiMonitoringSummary }>) {
  const t = useTranslations("AdminMonitoring.ai");
  const locale = useLocale();
  const number = new Intl.NumberFormat(locale);
  const percent = Math.round(ai.usagePercent);
  const indicator = {
    ok: "bg-success",
    warning: "bg-warning",
    exceeded: "bg-destructive",
  }[ai.alert];

  return (
    <div className="space-y-4">
      <p className="text-3xl font-semibold tabular-nums">
        {new Intl.NumberFormat(locale, { style: "currency", currency: "BRL" }).format(
          ai.estimatedCostBrl
        )}
      </p>
      <div className="space-y-1.5">
        <Progress
          value={Math.min(percent, 100)}
          aria-label={t("progressLabel")}
          aria-valuetext={t("progressText", { percent })}
          className="h-3 bg-muted"
          indicatorClassName={indicator}
        />
        <p className="text-sm text-muted-foreground">
          {t("budget", {
            percent,
            budget: new Intl.NumberFormat(locale, { style: "currency", currency: "BRL" }).format(
              ai.budgetBrl
            ),
          })}
        </p>
      </div>
      {ai.alert === "ok" ? (
        <p role="status" className="flex items-center gap-1.5 text-sm text-muted-foreground">
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          {t("alert.ok")}
        </p>
      ) : (
        <Alert variant={ai.alert === "exceeded" ? "destructive" : "warning"}>
          {ai.alert === "exceeded" ? (
            <OctagonAlert className="h-4 w-4" aria-hidden="true" />
          ) : (
            <AlertTriangle className="h-4 w-4" aria-hidden="true" />
          )}
          <AlertDescription>{t(`alert.${ai.alert}`, { percent })}</AlertDescription>
        </Alert>
      )}
      <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div>
          <dt className="text-sm text-muted-foreground">{t("calls")}</dt>
          <dd className="font-medium tabular-nums">{number.format(ai.calls)}</dd>
        </div>
        <div>
          <dt className="text-sm text-muted-foreground">{t("promptTokens")}</dt>
          <dd className="font-medium tabular-nums">{number.format(ai.promptTokens)}</dd>
        </div>
        <div>
          <dt className="text-sm text-muted-foreground">{t("outputTokens")}</dt>
          <dd className="font-medium tabular-nums">{number.format(ai.outputTokens)}</dd>
        </div>
      </dl>
      <p className="text-xs text-muted-foreground">{t("estimateNote", { month: ai.month })}</p>
    </div>
  );
}

function HealthBlock({ health }: Readonly<{ health: HealthMonitoring }>) {
  const t = useTranslations("AdminMonitoring.health");
  const total = Math.max(0, Math.floor(health.uptimeSeconds));
  const days = Math.floor(total / 86_400);
  const hours = Math.floor((total % 86_400) / 3_600);
  const minutes = Math.floor((total % 3_600) / 60);

  return (
    <div className="space-y-3">
      <dl className="divide-y divide-border">
        <ServiceRow label={t("database")} status={health.database} />
        <ServiceRow label={t("redis")} status={health.redis} />
        <div className="flex items-center justify-between gap-3 py-2">
          <dt className="text-sm text-muted-foreground">{t("version")}</dt>
          <dd className="break-all text-sm font-medium">{health.version}</dd>
        </div>
        <div className="flex items-center justify-between gap-3 py-2">
          <dt className="text-sm text-muted-foreground">{t("uptime")}</dt>
          <dd className="text-sm font-medium tabular-nums">
            {t("uptimeValue", { days, hours, minutes })}
          </dd>
        </div>
      </dl>
      <p className="text-xs text-muted-foreground">{t("instanceNote")}</p>
    </div>
  );
}

interface BlockViewProps<T> {
  readonly block: ReturnType<typeof useBlock<T>>;
  readonly retryLabel: string;
  readonly children: (data: T) => ReactNode;
}

/** Esqueleto no primeiro carregamento; erro com "tentar de novo", mantendo o último dado se houver. */
function BlockView<T>({ block, retryLabel, children }: BlockViewProps<T>): ReactNode {
  return (
    <div className="space-y-4">
      {block.error && (
        <LoadError
          message={block.error}
          onRetry={() => void block.reload()}
          retryLabel={retryLabel}
        />
      )}
      {block.data ? children(block.data) : block.isLoading && <BlockSkeleton />}
    </div>
  );
}

/** Monitoramento do admin (a rota herda RequireRole ADMIN do layout; o backend exige ADMIN em cada chamada). */
export function MonitoringPage() {
  const t = useTranslations("AdminMonitoring");
  const aiBlock = useBlock(getAiMonitoring, t("ai.loadError"));
  const healthBlock = useBlock(getHealthMonitoring, t("health.loadError"));
  const { reload: reloadAi } = aiBlock;
  const { reload: reloadHealth } = healthBlock;
  const [isRefreshing, setIsRefreshing] = useState(false);

  const refresh = useCallback(async () => {
    await Promise.all([reloadAi(), reloadHealth()]);
  }, [reloadAi, reloadHealth]);

  const refreshByButton = async () => {
    setIsRefreshing(true);
    await refresh();
    setIsRefreshing(false);
  };

  useEffect(() => {
    void refresh();
    const id = setInterval(() => void refresh(), REFRESH_MS);
    return () => clearInterval(id);
  }, [refresh]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold">{t("title")}</h2>
          <p className="text-sm text-muted-foreground">{t("subtitle")}</p>
        </div>
        <Button
          type="button"
          variant="outline"
          onClick={() => void refreshByButton()}
          disabled={isRefreshing}
        >
          <RefreshCw className="me-2 h-4 w-4" aria-hidden="true" />
          {t("refresh")}
        </Button>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t("ai.title")}</CardTitle>
          </CardHeader>
          <CardContent>
            <BlockView block={aiBlock} retryLabel={t("retry")}>
              {(ai) => <AiBlock ai={ai} />}
            </BlockView>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t("health.title")}</CardTitle>
          </CardHeader>
          <CardContent>
            <BlockView block={healthBlock} retryLabel={t("retry")}>
              {(health) => <HealthBlock health={health} />}
            </BlockView>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
