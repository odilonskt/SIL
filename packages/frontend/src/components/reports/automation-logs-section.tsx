"use client";

import { useCallback, useEffect, useState } from "react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import api from "@/lib/api";
import { getApiErrorMessage } from "@/lib/errors";

interface AutomationLog {
  id: string;
  status: "DRAFT" | "SCHEDULED" | "SENT" | "FAILED" | "CANCELED";
  sentAt: string | null;
  errorMessage: string | null;
  salesPost: { id: string; message: string; createdAt: string };
  connection: { id: string; platform: string; label: string; user: { name: string } };
}

const STATUS_VARIANT: Record<
  AutomationLog["status"],
  "default" | "secondary" | "destructive" | "outline"
> = {
  SENT: "default",
  FAILED: "destructive",
  SCHEDULED: "secondary",
  DRAFT: "outline",
  CANCELED: "outline",
};

/** Visão de ANALYST/ADMIN: log de publicações de todos os bots/canais, pra auditoria cross-user. */
export function AutomationLogsSection() {
  const [logs, setLogs] = useState<AutomationLog[] | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setError("");
    try {
      const response = await api.get<AutomationLog[]>("/automation/posts/admin/logs");
      setLogs(response.data);
    } catch (err) {
      setError(getApiErrorMessage(err, "Erro ao carregar os logs de automação"));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Logs de disparo de automação</CardTitle>
      </CardHeader>
      <CardContent>
        {error && (
          <Alert variant="destructive" className="mb-4">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        {logs === null && !error && (
          <div className="space-y-2">
            {Array.from({ length: 5 }).map((_, index) => (
              <Skeleton key={index} className="h-12 rounded-lg" />
            ))}
          </div>
        )}

        {logs !== null && logs.length === 0 && (
          <p className="text-sm text-muted-foreground">Nenhum disparo registrado ainda.</p>
        )}

        {logs !== null && logs.length > 0 && (
          <ul className="divide-y divide-border rounded-md border">
            {logs.map((log) => (
              <li
                key={log.id}
                className="flex items-center justify-between gap-3 px-3 py-3 text-sm"
              >
                <div className="min-w-0 flex-1">
                  <p
                    className="truncate font-medium"
                    title={`${log.connection.platform} — ${log.connection.label}`}
                  >
                    {log.connection.platform} — {log.connection.label}
                  </p>
                  <p className="truncate text-xs text-muted-foreground">
                    {log.connection.user.name}
                    {log.errorMessage ? ` · ${log.errorMessage}` : ""}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {log.sentAt && (
                    <span className="text-xs text-muted-foreground">
                      {new Date(log.sentAt).toLocaleString("pt-BR")}
                    </span>
                  )}
                  <Badge variant={STATUS_VARIANT[log.status]}>{log.status}</Badge>
                </div>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
