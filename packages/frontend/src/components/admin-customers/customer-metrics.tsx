"use client";

import { useEffect, useState } from "react";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import api from "@/lib/api";
import { getApiErrorMessage } from "@/lib/errors";

export const PERIODS = ["7", "30", "90"] as const;
type Period = (typeof PERIODS)[number];

export interface Metric {
  available: boolean;
  value: number | null;
}
export interface CustomerMetrics {
  period: number;
  total: number;
  newSignups: number;
  active: number;
  inactive: number;
  byPlan: { tier: string; count: number }[];
  canceled: Metric;
  trialConversion: Metric;
}

// Nome traduzido do plano; código desconhecido cai no texto cru.
export function usePlanLabel() {
  const t = useTranslations("AdminCustomers");
  const names = useTranslations("AdminCustomers.planNames");
  return (tier: string | null): string => {
    if (!tier || tier === "NONE") {
      return t("noPlan");
    }
    // has() só aceita as chaves conhecidas; o tipo não cobre código vindo da API.
    return names.has(tier as never) ? names(tier as never) : tier;
  };
}

export function parsePeriod(raw: string | null): Period {
  return PERIODS.find((p) => p === raw) ?? "30";
}

function MetricCard({
  label,
  definition,
  value,
}: Readonly<{
  label: string;
  definition: string;
  value: string;
}>) {
  return (
    <Card className="neu-panel">
      <CardContent className="space-y-1 p-4">
        <p className="text-sm font-medium text-muted-foreground">{label}</p>
        <p className="text-2xl font-semibold text-foreground">{value}</p>
        <p className="text-xs text-muted-foreground">{definition}</p>
      </CardContent>
    </Card>
  );
}

export function CustomerMetricsSection() {
  const t = useTranslations("AdminCustomers");
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const period = parsePeriod(searchParams.get("period"));
  const [data, setData] = useState<CustomerMetrics | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(true);
  const [reload, setReload] = useState(0);
  const planLabel = usePlanLabel();

  useEffect(() => {
    let cancelled = false;
    setBusy(true);
    setError("");
    api
      .get<CustomerMetrics>("admin/customers/metrics", { params: { period } })
      .then((res) => !cancelled && setData(res.data))
      .catch((e) => !cancelled && setError(getApiErrorMessage(e, t("metricsError"))))
      .finally(() => !cancelled && setBusy(false));
    return () => {
      cancelled = true;
    };
  }, [period, t, reload]);

  function changePeriod(next: string) {
    const qs = new URLSearchParams(searchParams.toString());
    qs.set("period", next);
    router.replace(`${pathname}?${qs.toString()}`);
  }

  const fmt = (m: Metric) => (m.available && m.value !== null ? String(m.value) : t("unavailable"));

  return (
    <section aria-labelledby="metrics-title" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="metrics-title" className="text-lg font-semibold text-foreground">
          {t("metricsTitle")}
        </h2>
        <label className="flex items-center gap-2 text-sm text-muted-foreground">
          {t("period")}
          <select
            value={period}
            onChange={(e) => changePeriod(e.target.value)}
            className="h-11 rounded-md border border-input bg-background px-2 text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {PERIODS.map((p) => (
              <option key={p} value={p}>
                {t("periodDays", { days: Number(p) })}
              </option>
            ))}
          </select>
        </label>
      </div>
      {error && (
        <Alert variant="destructive" role="alert">
          <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
            {error}
            <Button variant="outline" onClick={() => setReload((n) => n + 1)}>
              {t("retry")}
            </Button>
          </AlertDescription>
        </Alert>
      )}
      {!error && !data && (
        <div
          className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3"
          role="status"
          aria-label={t("loading")}
        >
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-28 w-full" />
          ))}
        </div>
      )}
      {!error && data && (
        <div aria-busy={busy} className={busy ? "space-y-3 opacity-60" : "space-y-3"}>
          <div className="stagger-in grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <MetricCard label={t("total")} definition={t("totalDef")} value={String(data.total)} />
            <MetricCard
              label={t("newSignups")}
              definition={t("newSignupsDef", { days: data.period })}
              value={String(data.newSignups)}
            />
            <MetricCard
              label={t("active")}
              definition={t("activeDef")}
              value={String(data.active)}
            />
            <MetricCard
              label={t("inactive")}
              definition={t("inactiveDef")}
              value={String(data.inactive)}
            />
            <MetricCard
              label={t("canceled")}
              definition={t("canceledDef")}
              value={fmt(data.canceled)}
            />
            <MetricCard
              label={t("trialConversion")}
              definition={t("trialConversionDef")}
              value={fmt(data.trialConversion)}
            />
          </div>
          {/* A tabela é a leitura do "por plano": sem gráfico, nada depende só de cor. */}
          <Card>
            <CardContent className="p-4">
              <table className="w-full text-sm">
                <caption className="pb-2 text-start font-medium text-foreground">
                  {t("byPlan")}
                  <span className="block text-xs font-normal text-muted-foreground">
                    {t("byPlanDef")}
                  </span>
                </caption>
                <thead className="sr-only">
                  <tr>
                    <th scope="col">{t("plan")}</th>
                    <th scope="col">{t("customers")}</th>
                  </tr>
                </thead>
                <tbody>
                  {data.byPlan.map((row) => (
                    <tr key={row.tier} className="border-t border-border">
                      <th scope="row" className="py-1.5 text-start font-normal text-foreground">
                        {planLabel(row.tier)}
                      </th>
                      <td className="py-1.5 text-end tabular-nums text-foreground">{row.count}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardContent>
          </Card>
        </div>
      )}
    </section>
  );
}
