"use client";

import { useCallback, useEffect, useState } from "react";

import { ChannelLogo } from "@/components/brand/platform-logo";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import api from "@/lib/api";
import { getApiErrorMessage } from "@/lib/errors";

import { PLATFORM_LABEL, type SocialConnection, type SocialPlatform } from "./types";

type LogStatus = "DRAFT" | "SCHEDULED" | "ASSISTED" | "SENT" | "FAILED" | "CANCELED";

const STATUS_LABEL: Record<LogStatus, string> = {
  DRAFT: "Rascunho",
  SCHEDULED: "Agendado",
  ASSISTED: "Aguardando envio manual",
  SENT: "Enviado",
  FAILED: "Falhou",
  CANCELED: "Cancelado",
};

interface BotLog {
  id: string;
  status: LogStatus;
  sentAt: string | null;
  errorMessage: string | null;
  connection: { id: string; platform: SocialPlatform; label: string };
  salesPost: { id: string; message: string; createdAt: string };
}

interface BotLogsSectionProps {
  readonly connections: SocialConnection[];
}

/** Log de envios dos bots do próprio usuário (GET /automation/bots/logs, exige plano com automação). */
export function BotLogsSection({ connections }: BotLogsSectionProps) {
  const [logs, setLogs] = useState<BotLog[]>([]);
  const [connectionId, setConnectionId] = useState("");
  const [onlyFailed, setOnlyFailed] = useState(false);
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(true);

  const load = useCallback(async () => {
    setIsLoading(true);
    setError("");
    try {
      const response = await api.get<BotLog[]>("/automation/bots/logs", {
        params: {
          connectionId: connectionId || undefined,
          status: onlyFailed ? "FAILED" : undefined,
        },
      });
      setLogs(response.data);
    } catch (err) {
      setError(getApiErrorMessage(err, "Erro ao carregar o log dos bots"));
    } finally {
      setIsLoading(false);
    }
  }, [connectionId, onlyFailed]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 space-y-0 sm:flex-row sm:items-center sm:justify-between">
        <CardTitle className="text-lg">Log dos bots</CardTitle>
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filtrar por canal"
            className="h-9 rounded-md border bg-background px-2 text-sm"
            value={connectionId}
            onChange={(event) => setConnectionId(event.target.value)}
          >
            <option value="">Todos os canais</option>
            {connections.map((connection) => (
              <option key={connection.id} value={connection.id}>
                {connection.label}
              </option>
            ))}
          </select>
          <Button
            variant={onlyFailed ? "default" : "outline"}
            size="sm"
            aria-pressed={onlyFailed}
            onClick={() => setOnlyFailed((value) => !value)}
          >
            Só falhas
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
        {!error && !isLoading && logs.length === 0 && (
          <p className="text-sm text-muted-foreground">Nenhum envio registrado.</p>
        )}
        {logs.length > 0 && (
          <ul className="divide-y divide-border rounded-md border">
            {logs.map((log) => (
              <li key={log.id} className="space-y-1 px-3 py-3 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{log.connection.label}</span>
                  <Badge variant="outline">
                    <ChannelLogo
                      platform={log.connection.platform}
                      label={PLATFORM_LABEL[log.connection.platform]}
                      size={16}
                      withName
                    />
                  </Badge>
                  <Badge variant={log.status === "FAILED" ? "destructive" : "secondary"}>
                    {STATUS_LABEL[log.status]}
                  </Badge>
                  <span className="text-xs text-muted-foreground">
                    {new Date(log.sentAt ?? log.salesPost.createdAt).toLocaleString("pt-BR")}
                  </span>
                </div>
                <p className="text-muted-foreground">{log.salesPost.message}</p>
                {log.errorMessage && <p className="text-destructive">{log.errorMessage}</p>}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
