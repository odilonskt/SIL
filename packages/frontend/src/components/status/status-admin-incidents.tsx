"use client";

import { useCallback, useEffect, useState } from "react";

import { useAuth } from "@/components/auth/auth-provider";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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

import { SEVERITY_LABEL, type IncidentSeverity, type StatusIncident } from "./status-types";

export function StatusAdminIncidents(): React.JSX.Element {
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
