"use client";

import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, RefreshCw, XCircle } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useAuth } from "@/components/auth/auth-provider";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { getApiErrorMessage } from "@/lib/errors";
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

const POLL_INTERVAL_MS = 30_000;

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
          {t("heading")}
        </h1>
        <p className="mt-3 text-muted-foreground">
          {t.rich("description", {
            endpoint: () => (
              <code className="rounded bg-muted px-1.5 py-0.5 text-sm">
                /api/v1/status
              </code>
            ),
          })}
        </p>
      </div>

      <div className="mt-10" aria-live="polite">
        {error ? (
          <Card className="border-destructive/50">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-destructive">
                <XCircle className="h-5 w-5" aria-hidden="true" />
                {t("errorTitle")}
              </CardTitle>
              <CardDescription>{t("errorDescription")}</CardDescription>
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
            {report && (
              <CardContent>
                <ul className="divide-y divide-border">
                  {(
                    Object.keys(serviceLabels) as Array<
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
                          {serviceLabels[key]}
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
                          {isUp ? t("operational") : t("down")}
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
        {t("autoRefresh")}
      </div>

      <StatusSubscribeForm />
      <StatusAdminNotify />
    </main>
  );
}

function StatusSubscribeForm() {
  const t = useTranslations("Status.subscribe");
  const [email, setEmail] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [result, setResult] = useState<"success" | "error" | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setResult(null);
    try {
      await api.post("/status/subscribe", { email });
      setResult("success");
      setEmail("");
    } catch {
      setResult("error");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Card className="mt-8">
      <CardHeader>
        <CardTitle className="text-base">{t("heading")}</CardTitle>
        <CardDescription>{t("description")}</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit} className="flex flex-col gap-3 sm:flex-row">
          <Label htmlFor="statusSubscribeEmail" className="sr-only">
            {t("emailPlaceholder")}
          </Label>
          <Input
            id="statusSubscribeEmail"
            type="email"
            required
            placeholder={t("emailPlaceholder")}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            disabled={isSubmitting}
            className="flex-1"
          />
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting ? t("submitting") : t("submit")}
          </Button>
        </form>
        {result === "success" && (
          <Alert className="mt-3">
            <AlertDescription>{t("success")}</AlertDescription>
          </Alert>
        )}
        {result === "error" && (
          <Alert variant="destructive" className="mt-3">
            <AlertDescription>{t("error")}</AlertDescription>
          </Alert>
        )}
      </CardContent>
    </Card>
  );
}

function StatusAdminNotify() {
  const { user } = useAuth();
  const [message, setMessage] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState("");

  if (user?.role !== "ADMIN") {
    return null;
  }

  const handleNotify = async () => {
    if (!message.trim()) return;
    setIsSending(true);
    setError("");
    setResult("");
    try {
      const response = await api.post<{ notified: number }>("/status/notify", {
        message,
      });
      setResult(`Aviso enviado para ${response.data.notified} inscrito(s).`);
      setMessage("");
    } catch (err) {
      setError(getApiErrorMessage(err, "Erro ao enviar o aviso"));
    } finally {
      setIsSending(false);
    }
  };

  return (
    <Card className="mt-6 border-dashed">
      <CardHeader>
        <CardTitle className="text-base">Painel do admin — notificar inscritos</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <Label htmlFor="statusNotifyMessage" className="sr-only">
          Mensagem
        </Label>
        <textarea
          id="statusNotifyMessage"
          rows={3}
          placeholder="Ex.: Estamos investigando uma instabilidade na API..."
          className="flex w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm transition-colors placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          disabled={isSending}
        />
        <Button size="sm" onClick={handleNotify} disabled={isSending || !message.trim()}>
          {isSending ? "Enviando..." : "Enviar aviso"}
        </Button>
        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
        {result && (
          <Alert>
            <AlertDescription>{result}</AlertDescription>
          </Alert>
        )}
      </CardContent>
    </Card>
  );
}
