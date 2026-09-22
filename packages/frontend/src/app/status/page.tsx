"use client";

import { useCallback, useEffect, useState } from "react";

import { CheckCircle2, RefreshCw, XCircle } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";

import { useAuth } from "@/components/auth/auth-provider";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import api from "@/lib/api";
import { getApiErrorMessage } from "@/lib/errors";

type IncidentSeverity = "INFO" | "MINOR" | "MAJOR";

interface StatusIncident {
  id: string;
  title: string;
  message: string;
  severity: IncidentSeverity;
  resolvedAt: string | null;
  createdAt: string;
}

const SEVERITY_LABEL: Record<IncidentSeverity, string> = {
  INFO: "Informativo",
  MINOR: "Instabilidade menor",
  MAJOR: "Incidente grave",
};

const SEVERITY_VARIANT: Record<IncidentSeverity, "default" | "secondary" | "destructive"> = {
  INFO: "secondary",
  MINOR: "default",
  MAJOR: "destructive",
};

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
      const data = (err as { response?: { data?: HealthReport } }).response?.data;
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
    void fetchStatus();
    const interval = setInterval(() => {
      void fetchStatus();
    }, POLL_INTERVAL_MS);
    return () => clearInterval(interval);
  }, [fetchStatus]);

  const overallOk = report?.status === "ok";

  return (
    <main className="mx-auto max-w-2xl px-4 py-16 sm:px-6">
      <div className="text-center">
        <h1 className="text-balance text-3xl font-semibold tracking-tight">{t("heading")}</h1>
        <p className="mt-3 text-muted-foreground">
          {t.rich("description", {
            endpoint: () => (
              <code className="rounded bg-muted px-1.5 py-0.5 text-sm">/api/v1/status</code>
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
          <Card className={overallOk ? "border-emerald-500/40" : "border-amber-500/50"}>
            <CardHeader>
              <CardTitle
                className={`flex items-center gap-2 ${
                  overallOk ? "text-emerald-600" : "text-amber-600"
                }`}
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
                  {(Object.keys(serviceLabels) as Array<keyof HealthReport["services"]>).map(
                    (key) => {
                      const status = report.services[key];
                      const isUp = status === "up";
                      return (
                        <li key={key} className="flex items-center justify-between py-3">
                          <span className="text-sm font-medium">{serviceLabels[key]}</span>
                          <span
                            className={`flex items-center gap-1.5 text-sm font-medium ${
                              isUp ? "text-emerald-600" : "text-red-600"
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
            )}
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

function StatusIncidentHistory(): React.JSX.Element {
  const [incidents, setIncidents] = useState<StatusIncident[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const response = await api.get<StatusIncident[]>("/status/incidents");
      setIncidents(response.data);
    } catch {
      // Sem histórico em caso de falha — a checagem em tempo real acima continua valendo.
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (isLoading || incidents.length === 0) {
    return <></>;
  }

  return (
    <Card className="mt-8">
      <CardHeader>
        <CardTitle className="text-base">Histórico de incidentes</CardTitle>
      </CardHeader>
      <CardContent>
        <ul className="divide-y divide-border">
          {incidents.map((incident) => (
            <li key={incident.id} className="py-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium">{incident.title}</span>
                <div className="flex items-center gap-2">
                  <Badge variant={SEVERITY_VARIANT[incident.severity]}>
                    {SEVERITY_LABEL[incident.severity]}
                  </Badge>
                  <Badge variant={incident.resolvedAt ? "outline" : "secondary"}>
                    {incident.resolvedAt ? "Resolvido" : "Em aberto"}
                  </Badge>
                </div>
              </div>
              <p className="mt-1 text-sm text-muted-foreground">{incident.message}</p>
              <p className="mt-1 text-xs text-muted-foreground">
                {new Date(incident.createdAt).toLocaleString("pt-BR")}
              </p>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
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
        <form
          onSubmit={(e) => {
            void handleSubmit(e);
          }}
          className="flex flex-col gap-3 sm:flex-row"
        >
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

function StatusAdminIncidents(): React.JSX.Element {
  const { user } = useAuth();
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [severity, setSeverity] = useState<IncidentSeverity>("MINOR");
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState("");
  const [openIncidents, setOpenIncidents] = useState<StatusIncident[]>([]);
  const [resolvingId, setResolvingId] = useState<string | null>(null);

  const loadOpen = useCallback(async () => {
    try {
      const response = await api.get<StatusIncident[]>("/status/incidents");
      setOpenIncidents(response.data.filter((i) => !i.resolvedAt));
    } catch {
      // Lista fica vazia; o formulário de publicar incidente continua funcionando.
    }
  }, []);

  useEffect(() => {
    if (user?.role === "ADMIN") {
      void loadOpen();
    }
  }, [user, loadOpen]);

  if (user?.role !== "ADMIN") {
    return <></>;
  }

  const handlePublish = async () => {
    // eslint-disable-next-line sonarjs/null-dereference -- title/message are string state (useState("")), never null/undefined
    if (!title.trim() || !message.trim()) {
      return;
    }
    setIsSending(true);
    setError("");
    setResult("");
    try {
      await api.post("/status/incidents", { title, message, severity });
      setResult("Incidente publicado e inscritos notificados por e-mail.");
      setTitle("");
      setMessage("");
      setSeverity("MINOR");
      await loadOpen();
    } catch (err) {
      setError(getApiErrorMessage(err, "Erro ao publicar o incidente"));
    } finally {
      setIsSending(false);
    }
  };

  const handleResolve = async (id: string) => {
    setResolvingId(id);
    try {
      await api.patch(`/status/incidents/${id}/resolve`);
      await loadOpen();
    } catch (err) {
      setError(getApiErrorMessage(err, "Erro ao marcar o incidente como resolvido"));
    } finally {
      setResolvingId(null);
    }
  };

  return (
    <Card className="mt-6 border-dashed">
      <CardHeader>
        <CardTitle className="text-base">Painel do admin — incidentes</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {openIncidents.length > 0 && (
          <ul className="space-y-2">
            {openIncidents.map((incident) => (
              <li
                key={incident.id}
                className="flex items-center justify-between gap-2 rounded-md border border-border px-3 py-2 text-sm"
              >
                <span>{incident.title}</span>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={resolvingId === incident.id}
                  onClick={() => {
                    void handleResolve(incident.id);
                  }}
                >
                  {resolvingId === incident.id ? "..." : "Marcar resolvido"}
                </Button>
              </li>
            ))}
          </ul>
        )}

        <div className="space-y-3">
          <div>
            <Label htmlFor="incidentTitle" className="mb-1 block text-xs">
              Título
            </Label>
            <Input
              id="incidentTitle"
              placeholder="Ex.: Instabilidade na API"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              disabled={isSending}
            />
          </div>
          <div>
            <Label htmlFor="incidentSeverity" className="mb-1 block text-xs">
              Severidade
            </Label>
            <Select value={severity} onValueChange={(v) => setSeverity(v as IncidentSeverity)}>
              <SelectTrigger id="incidentSeverity">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(Object.keys(SEVERITY_LABEL) as IncidentSeverity[]).map((s) => (
                  <SelectItem key={s} value={s}>
                    {SEVERITY_LABEL[s]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label htmlFor="incidentMessage" className="mb-1 block text-xs">
              Mensagem
            </Label>
            <textarea
              id="incidentMessage"
              rows={3}
              placeholder="Ex.: Estamos investigando uma instabilidade na API..."
              className="flex w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm transition-colors placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              disabled={isSending}
            />
          </div>
          <Button
            size="sm"
            onClick={() => {
              void handlePublish();
            }}
            disabled={isSending || !title.trim() || !message.trim()}
          >
            {isSending ? "Publicando..." : "Publicar incidente"}
          </Button>
        </div>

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
