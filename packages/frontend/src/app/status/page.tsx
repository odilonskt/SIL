"use client";

import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, RefreshCw, XCircle } from "lucide-react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import api from "@/lib/api";

type ServiceStatus = "up" | "down";

interface HealthReport {
  status: "ok" | "degraded";
  timestamp: string;
  services: {
    api: ServiceStatus;
    database: ServiceStatus;
    redis: ServiceStatus;
  };
}

const SERVICE_LABELS: Record<keyof HealthReport["services"], string> = {
  api: "API",
  database: "Banco de dados",
  redis: "Fila / rate limit (Redis)",
};

const POLL_INTERVAL_MS = 30_000;

export default function StatusPage() {
  const [report, setReport] = useState<HealthReport | null>(null);
  const [error, setError] = useState(false);
  const [checkedAt, setCheckedAt] = useState<Date | null>(null);

  const fetchStatus = useCallback(async () => {
    try {
      const response = await api.get<HealthReport>("/status");
      setReport(response.data);
      setError(false);
    } catch (err) {
      // Um 503 também cai aqui (axios trata como erro), mas o corpo ainda
      // traz o relatório real de qual serviço está fora.
      const data = (err as { response?: { data?: HealthReport } }).response
        ?.data;
      if (data) {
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
    fetchStatus();
    const interval = setInterval(fetchStatus, POLL_INTERVAL_MS);
    return () => clearInterval(interval);
  }, [fetchStatus]);

  const overallOk = report?.status === "ok";

  return (
    <main className="mx-auto max-w-2xl px-4 py-16 sm:px-6">
      <div className="text-center">
        <h1 className="text-balance text-3xl font-bold tracking-tight">
          Status da plataforma
        </h1>
        <p className="mt-3 text-muted-foreground">
          Atualiza a cada 30 segundos. Você também pode consultar direto em{" "}
          <code className="rounded bg-muted px-1.5 py-0.5 text-sm">
            /api/v1/status
          </code>
          .
        </p>
      </div>

      <div className="mt-10" aria-live="polite">
        {error ? (
          <Card className="border-destructive/50">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-destructive">
                <XCircle className="h-5 w-5" aria-hidden="true" />
                Não foi possível consultar o status
              </CardTitle>
              <CardDescription>
                A própria API não respondeu. Tente novamente em instantes.
              </CardDescription>
            </CardHeader>
          </Card>
        ) : (
          <Card
            className={
              overallOk ? "border-emerald-500/40" : "border-amber-500/50"
            }
          >
            <CardHeader>
              <CardTitle
                className={
                  "flex items-center gap-2 " +
                  (overallOk ? "text-emerald-600" : "text-amber-600")
                }
              >
                {overallOk ? (
                  <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
                ) : (
                  <XCircle className="h-5 w-5" aria-hidden="true" />
                )}
                {overallOk
                  ? "Todos os sistemas operando normalmente"
                  : "Alguns serviços estão com problema"}
              </CardTitle>
              {checkedAt && (
                <CardDescription>
                  Última checagem: {checkedAt.toLocaleTimeString("pt-BR")}
                </CardDescription>
              )}
            </CardHeader>
            {report && (
              <CardContent>
                <ul className="divide-y divide-border">
                  {(
                    Object.keys(SERVICE_LABELS) as Array<
                      keyof HealthReport["services"]
                    >
                  ).map((key) => {
                    const status = report.services[key];
                    const isUp = status === "up";
                    return (
                      <li
                        key={key}
                        className="flex items-center justify-between py-3"
                      >
                        <span className="text-sm font-medium">
                          {SERVICE_LABELS[key]}
                        </span>
                        <span
                          className={
                            "flex items-center gap-1.5 text-sm font-medium " +
                            (isUp ? "text-emerald-600" : "text-red-600")
                          }
                        >
                          {isUp ? (
                            <CheckCircle2
                              className="h-4 w-4"
                              aria-hidden="true"
                            />
                          ) : (
                            <XCircle className="h-4 w-4" aria-hidden="true" />
                          )}
                          {isUp ? "Operacional" : "Fora do ar"}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </CardContent>
            )}
          </Card>
        )}
      </div>

      <div className="mt-6 flex items-center justify-center gap-2 text-xs text-muted-foreground">
        <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
        Atualização automática a cada 30s
      </div>
    </main>
  );
}
