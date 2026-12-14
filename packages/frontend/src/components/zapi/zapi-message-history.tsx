"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { RefreshCw } from "lucide-react";

import type { SalesPost } from "@/components/automations/types";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { getApiErrorMessage } from "@/lib/errors";
import { cn } from "@/lib/utils";

import { HISTORY_FILTERS, STATUS_VIEW, type HistoryFilter } from "./message-status";
import { zapiApi } from "./zapi-api";
import type { ZapiConnection } from "./zapi-types";

const REFRESH_WHILE_QUEUED_MS = 8000;

const formatWhen = (iso: string) =>
  new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" }).format(
    new Date(iso)
  );

interface ZapiMessageHistoryProps {
  readonly connections: readonly ZapiConnection[];
  /** Muda quando o usuário envia algo: recarrega a lista sem esperar o intervalo. */
  readonly refreshKey: number;
  readonly groupId: string;
  readonly onGroupChange: (id: string) => void;
}

/**
 * Histórico de mensagens, como a linha do tempo de um CRM: o que foi dito, para quais grupos e em que situação.
 * Filtros de grupo e situação vão para o servidor; enquanto algo está na fila, a lista se atualiza sozinha.
 */
export function ZapiMessageHistory({
  connections,
  refreshKey,
  groupId,
  onGroupChange,
}: Readonly<ZapiMessageHistoryProps>) {
  const [filter, setFilter] = useState<HistoryFilter>("all");
  const [posts, setPosts] = useState<SalesPost[] | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  // Só a resposta da última chamada vale: uma resposta lenta de filtro antigo não sobrescreve a nova.
  const latest = useRef(0);
  // A atualização automática não abre outra chamada enquanto a última não terminou (senão cada resposta vira "velha").
  const inFlight = useRef(false);
  const load = useCallback(async () => {
    const ticket = ++latest.current;
    inFlight.current = true;
    setLoading(true);
    try {
      const data = await zapiApi.listMessages({
        ...(groupId ? { connectionId: groupId } : {}),
        ...(filter === "all" ? {} : { status: filter }),
      });
      if (ticket === latest.current) {
        setPosts(data);
        setError("");
      }
    } catch (err) {
      if (ticket === latest.current) {
        setError(getApiErrorMessage(err, "Não foi possível carregar o histórico"));
      }
    } finally {
      if (ticket === latest.current) {
        inFlight.current = false;
        setLoading(false);
      }
    }
  }, [groupId, filter]);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  const hasQueued = posts?.some((post) => post.status === "SCHEDULED") ?? false;
  useEffect(() => {
    if (!hasQueued || error) {
      return;
    }
    // Aba escondida não consulta; ao voltar, o próximo ciclo atualiza.
    const id = window.setInterval(() => {
      if (!document.hidden && !inFlight.current) {
        void load();
      }
    }, REFRESH_WHILE_QUEUED_MS);
    return () => window.clearInterval(id);
  }, [hasQueued, error, load]);

  return (
    <Card>
      <CardHeader className="flex-row flex-wrap items-center justify-between gap-2 space-y-0">
        <CardTitle className="text-base">Histórico de mensagens</CardTitle>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="min-h-11"
          disabled={loading}
          onClick={() => void load()}
        >
          <RefreshCw aria-hidden="true" className="me-2 size-4" />
          Atualizar
        </Button>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        <div className="flex flex-wrap items-center gap-2">
          <div role="group" aria-label="Filtrar por situação" className="flex flex-wrap gap-2">
            {HISTORY_FILTERS.map(({ key, label }) => (
              <button
                key={key}
                type="button"
                aria-pressed={filter === key}
                onClick={() => setFilter(key)}
                className={cn(
                  "min-h-11 rounded-full border px-3 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  filter === key
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-background hover:bg-muted/50"
                )}
              >
                {label}
              </button>
            ))}
          </div>
          <select
            aria-label="Filtrar por grupo"
            value={groupId}
            onChange={(event) => onGroupChange(event.target.value)}
            className="h-11 rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <option value="">Todos os grupos</option>
            {connections.map((connection) => (
              <option key={connection.id} value={connection.id}>
                {connection.label}
              </option>
            ))}
          </select>
        </div>

        {error && (
          <Alert variant="destructive" role="alert">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        {posts === null && !error && <Skeleton className="h-24 w-full" />}

        {posts?.length === 0 && (
          <p className="text-muted-foreground">
            Nenhuma mensagem com esse filtro ainda. Escreva a primeira acima.
          </p>
        )}

        {posts && posts.length > 0 && (
          <ul className="space-y-3">
            {posts.map((post) => (
              <li key={post.id} className="space-y-2 rounded-md border p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Badge variant={STATUS_VIEW[post.status].variant}>
                    {STATUS_VIEW[post.status].label}
                  </Badge>
                  <time dateTime={post.createdAt} className="text-xs text-muted-foreground">
                    {formatWhen(post.createdAt)}
                  </time>
                </div>
                <p className="whitespace-pre-wrap break-words">{post.message}</p>
                <ul className="flex flex-wrap gap-2">
                  {post.targets.map((target, index) => (
                    <li key={target.id ?? `${post.id}-${index}`}>
                      <Badge variant="outline" className="gap-1.5">
                        {target.connection?.label ?? "Grupo removido"}
                        <span className="text-muted-foreground">
                          · {STATUS_VIEW[target.status].label}
                        </span>
                      </Badge>
                      {target.errorMessage && (
                        <span className="ms-2 text-xs text-destructive">
                          Falha: {target.errorMessage}
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
