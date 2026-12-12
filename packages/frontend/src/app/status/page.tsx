"use client";

import { useCallback, useEffect, useState } from "react";

import { CheckCircle2, RefreshCw, XCircle } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";

import { StatusAdminIncidents } from "@/components/status/status-admin-incidents";
import { StatusIncidentHistory } from "@/components/status/status-incident-history";
import { StatusSubscribeForm } from "@/components/status/status-subscribe-form";
import { POLL_INTERVAL_MS, type HealthReport } from "@/components/status/status-types";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import api from "@/lib/api";

export default function StatusPage() {
  const t = useTranslations("Status");
  const format = useFormatter();
  const [report, setReport] = useState<HealthReport | null>(null);
  const [error, setError] = useState(false);
  const [checkedAt, setCheckedAt] = useState<Date | null>(null);

  const serviceLabels: Record<keyof HealthReport["services"], string> = {
    api: t("services.api"),
    database: t("services.database"),
    redis: t("services.redis"),
  };

  const fetchStatus = useCallback(async () => {
    try {
      const response = await api.get<HealthReport>("/status");
      setReport(response.data);
      setError(false);
    } catch (err) {
      // Um 503 também cai aqui (axios trata como erro), mas o corpo ainda
      // traz o relatório real de qual serviço está fora.
      const data = (err as { response?: { data?: HealthReport } }).response?.data;
      // 502/504 do balanceador chegam com corpo HTML (string): só um relatório de verdade vira relatório.
      if (data && typeof data === "object" && data.services) {
        setReport(data);
        setError(false);
      } else {
        setError(true);
      }
    } finally {
      setCheckedAt(new Date());
    }
  }, []);

  useEffect(() => {
    void fetchStatus();
    const interval = setInterval(() => {
      void fetchStatus();
    }, POLL_INTERVAL_MS);
    return () => clearInterval(interval);
  }, [fetchStatus]);

  const overallOk = report?.status === "ok";
  // Sem resposta nem erro ainda: não afirma "degradado" antes da 1ª confirmação do backend.
  const checking = !error && !report;
  const showReport = !error && report;

  return (
    <main
      id="conteudo-principal"
      tabIndex={-1}
      className="mx-auto max-w-2xl px-4 py-16 focus:outline-none sm:px-6"
    >
      <div className="text-center">
        <h1 className="text-balance text-3xl font-semibold tracking-tight">{t("heading")}</h1>
        <p className="mt-3 text-muted-foreground">
          {t.rich("description", {
            endpoint: (chunks) => (
              <code className="rounded bg-muted px-1.5 py-0.5 text-sm">{chunks}</code>
            ),
          })}
        </p>
      </div>

      <div className="mt-10" aria-live="polite" aria-busy={checking}>
        {error && (
          <Card className="border-destructive/50">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-destructive">
                <XCircle className="h-5 w-5" aria-hidden="true" />
                {t("errorTitle")}
              </CardTitle>
              <CardDescription>{t("errorDescription")}</CardDescription>
            </CardHeader>
          </Card>
        )}
        {checking && (
          <Card>
            <CardHeader>
              <CardTitle>{t("checking")}</CardTitle>
              <Skeleton className="h-4 w-40" />
            </CardHeader>
            <CardContent className="space-y-3">
              <Skeleton className="h-6 w-full" />
              <Skeleton className="h-6 w-full" />
              <Skeleton className="h-6 w-full" />
            </CardContent>
          </Card>
        )}
        {showReport && (
          <Card className={overallOk ? "border-success/50" : "border-warning/50"}>
            <CardHeader>
              <CardTitle
                className={`flex items-center gap-2 ${overallOk ? "text-success" : "text-foreground"}`}
              >
                {overallOk ? (
                  <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
                ) : (
                  <XCircle className="h-5 w-5" aria-hidden="true" />
                )}
                {overallOk ? t("allOk") : t("someDown")}
              </CardTitle>
              {checkedAt && (
                <CardDescription>
                  {t("lastChecked", {
                    time: format.dateTime(checkedAt, { timeStyle: "medium" }),
                  })}
                </CardDescription>
              )}
            </CardHeader>
            <CardContent>
              <ul className="divide-y divide-border">
                {(Object.keys(serviceLabels) as Array<keyof HealthReport["services"]>).map(
                  (key) => {
                    const isUp = report.services[key] === "up";
                    return (
                      <li key={key} className="flex items-center justify-between py-3">
                        <span className="text-sm font-medium">{serviceLabels[key]}</span>
                        <span
                          className={`flex items-center gap-1.5 text-sm font-medium ${
                            isUp ? "text-success" : "text-destructive"
                          }`}
                        >
                          {isUp ? (
                            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                          ) : (
                            <XCircle className="h-4 w-4" aria-hidden="true" />
                          )}
                          {isUp ? t("operational") : t("down")}
                        </span>
                      </li>
                    );
                  }
                )}
              </ul>
            </CardContent>
          </Card>
        )}
      </div>

      <div className="mt-6 flex items-center justify-center gap-2 text-xs text-muted-foreground">
        <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
        {t("autoRefresh")}
      </div>

      <StatusIncidentHistory />
      <StatusSubscribeForm />
      <StatusAdminIncidents />
    </main>
  );
}
