"use client";

import { useEffect, useMemo, useState } from "react";

import { Send } from "lucide-react";
import Link from "next/link";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { getApiErrorMessage, getApiErrorStatus } from "@/lib/errors";
import { cn } from "@/lib/utils";

import { MESSAGE_MAX_LENGTH } from "./message-status";
import { zapiApi } from "./zapi-api";
import { ZapiMessageHistory } from "./zapi-message-history";
import type { ZapiConnection } from "./zapi-types";

const normalize = (text: string) => text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Mesmo teto do `CreateSalesPostDto` (connectionIds): acima disso o servidor responde 400. */
const MAX_RECIPIENTS = 50;

type Segment = "all" | "active" | "paused";
const SEGMENTS: readonly { key: Segment; label: string }[] = [
  { key: "all", label: "Todos" },
  { key: "active", label: "Ativos" },
  { key: "paused", label: "Pausados" },
];

/**
 * Central de mensagens dos grupos, no jeito de um CRM: os grupos conectados são os contatos (busca, segmento e
 * seleção em lote), a mensagem tem prévia no formato do WhatsApp e o histórico mostra o que saiu e para onde.
 * Só envia para grupos ATIVOS que o usuário conectou; plano, intervalo mínimo e limite diário valem no servidor.
 */
export function ZapiMessagesPage({ initialGroupId }: Readonly<{ initialGroupId?: string }>) {
  const [connections, setConnections] = useState<ZapiConnection[] | null>(null);
  const [planBlocked, setPlanBlocked] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [query, setQuery] = useState("");
  const [segment, setSegment] = useState<Segment>("all");
  const [message, setMessage] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState("");
  const [notice, setNotice] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);
  const [historyGroup, setHistoryGroup] = useState(initialGroupId ?? "");

  useEffect(() => {
    let cancelled = false;
    zapiApi
      .listConnections()
      .then((loaded) => {
        if (cancelled) {
          return;
        }
        setConnections(loaded);
        // Veio de "Enviar mensagem" na página de um grupo: já chega com ele marcado.
        const preselected = loaded.find((c) => c.id === initialGroupId && c.isActive);
        if (preselected) {
          setSelected(new Set([preselected.id]));
        }
      })
      .catch((err: unknown) => {
        if (cancelled) {
          return;
        }
        if (getApiErrorStatus(err) === 403) {
          setPlanBlocked(true);
        } else {
          setLoadError(getApiErrorMessage(err, "Não foi possível carregar os grupos"));
        }
      });
    return () => {
      cancelled = true;
    };
  }, [initialGroupId]);

  const visible = useMemo(() => {
    const needle = normalize(query.trim());
    return (connections ?? []).filter(
      (c) =>
        (segment === "all" || (segment === "active") === c.isActive) &&
        (!needle || normalize(c.label).includes(needle))
    );
  }, [connections, query, segment]);

  const activeVisible = visible.filter((c) => c.isActive);
  const allVisibleSelected =
    activeVisible.length > 0 && activeVisible.every((c) => selected.has(c.id));
  const trimmed = message.trim();
  const canSend = trimmed.length > 0 && selected.size > 0 && !sending;
  const groupCount = `${selected.size} ${selected.size === 1 ? "grupo" : "grupos"}`;

  const toggle = (id: string) =>
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) {
        next.delete(id);
      } else if (next.size < MAX_RECIPIENTS) {
        next.add(id);
      }
      return next;
    });

  const toggleAllVisible = () =>
    setSelected((current) => {
      const next = new Set(current);
      for (const c of activeVisible) {
        if (allVisibleSelected) {
          next.delete(c.id);
        } else if (next.size < MAX_RECIPIENTS) {
          next.add(c.id);
        }
      }
      return next;
    });

  const send = async () => {
    setConfirming(false);
    setSending(true);
    setSendError("");
    setNotice("");
    try {
      const ids = [...selected];
      await zapiApi.sendMessage(trimmed, ids);
      setNotice(
        `Mensagem na fila para ${ids.length} ${ids.length === 1 ? "grupo" : "grupos"}. Acompanhe a situação no histórico.`
      );
      setMessage("");
      setRefreshKey((key) => key + 1);
    } catch (err) {
      setSendError(getApiErrorMessage(err, "Não foi possível enviar a mensagem"));
    } finally {
      setSending(false);
    }
  };

  if (planBlocked) {
    return (
      <div className="mx-auto max-w-3xl">
        <Alert variant="warning" role="status">
          <AlertDescription className="space-y-3">
            <p className="font-medium">O seu plano não inclui WhatsApp em grupos</p>
            <Link href="/settings/billing" className={buttonVariants({ size: "sm" })}>
              Ver planos
            </Link>
          </AlertDescription>
        </Alert>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Mensagens para os grupos</h1>
        <p className="text-sm text-muted-foreground">
          Escolha os grupos, escreva a mensagem e envie. Para proteger o seu número, o envio segue
          os limites por hora e por dia e o horário de silêncio.
        </p>
      </header>

      {loadError && (
        <Alert variant="destructive" role="alert">
          <AlertDescription>{loadError}</AlertDescription>
        </Alert>
      )}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">1. Para quem</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            {connections === null && !loadError && <Skeleton className="h-32 w-full" />}

            {connections?.length === 0 && (
              <p className="text-muted-foreground">
                Nenhum grupo conectado ainda.{" "}
                <Link href="/bots/whatsapp" className="underline underline-offset-4">
                  Conectar um grupo
                </Link>
              </p>
            )}

            {connections && connections.length > 0 && (
              <>
                <input
                  type="search"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  aria-label="Buscar grupo"
                  placeholder="Buscar grupo"
                  className="h-11 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                />
                <div role="group" aria-label="Segmento" className="flex flex-wrap gap-2">
                  {SEGMENTS.map(({ key, label }) => (
                    <button
                      key={key}
                      type="button"
                      aria-pressed={segment === key}
                      onClick={() => setSegment(key)}
                      className={cn(
                        "min-h-11 rounded-full border px-3 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        segment === key
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border bg-background hover:bg-muted/50"
                      )}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <div className="flex items-center justify-between gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="min-h-11"
                    disabled={activeVisible.length === 0}
                    onClick={toggleAllVisible}
                  >
                    {allVisibleSelected ? "Desmarcar a lista" : "Marcar todos da lista"}
                  </Button>
                  <p className="text-xs text-muted-foreground">
                    {selected.size} {selected.size === 1 ? "selecionado" : "selecionados"} (máximo{" "}
                    {MAX_RECIPIENTS} por envio)
                  </p>
                </div>

                {visible.length === 0 && (
                  <p className="text-muted-foreground">Nenhum grupo com essa busca.</p>
                )}
                <ul className="max-h-96 space-y-2 overflow-y-auto">
                  {visible.map((c) => (
                    <li key={c.id}>
                      <label
                        className={cn(
                          "flex min-h-11 cursor-pointer items-center gap-3 rounded-md border p-2",
                          !c.isActive && "cursor-not-allowed opacity-60"
                        )}
                      >
                        <input
                          type="checkbox"
                          className="size-4"
                          checked={selected.has(c.id)}
                          disabled={!c.isActive}
                          onChange={() => toggle(c.id)}
                        />
                        <span
                          aria-hidden="true"
                          className="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold"
                        >
                          {c.label.trim().charAt(0).toLocaleUpperCase("pt-BR") || "#"}
                        </span>
                        <span className="min-w-0 flex-1 truncate">{c.label}</span>
                        <Badge variant={c.isActive ? "success" : "outline"}>
                          {c.isActive ? "Ativo" : "Pausado"}
                        </Badge>
                      </label>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">2. Mensagem</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 text-sm">
            <div className="space-y-1">
              <label htmlFor="mensagem-grupos" className="font-medium">
                Texto da mensagem
              </label>
              <textarea
                id="mensagem-grupos"
                value={message}
                maxLength={MESSAGE_MAX_LENGTH}
                disabled={sending}
                rows={6}
                aria-describedby="mensagem-grupos-contador"
                onChange={(event) => setMessage(event.target.value)}
                className="w-full rounded-md border border-input bg-background p-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
              <p id="mensagem-grupos-contador" className="text-end text-xs text-muted-foreground">
                {message.length}/{MESSAGE_MAX_LENGTH}
              </p>
            </div>

            <div role="group" aria-label="Prévia da mensagem" className="rounded-md bg-muted p-3">
              <p className="mb-2 text-xs text-muted-foreground">Prévia no WhatsApp</p>
              <p className="ms-auto w-fit max-w-full whitespace-pre-wrap break-words rounded-lg rounded-ee-none bg-success-soft p-3">
                {trimmed || "A mensagem aparece aqui enquanto você escreve."}
              </p>
            </div>

            {sendError && (
              <Alert variant="destructive" role="alert">
                <AlertDescription>{sendError}</AlertDescription>
              </Alert>
            )}
            {notice && (
              <Alert variant="success" role="status">
                <AlertDescription>{notice}</AlertDescription>
              </Alert>
            )}

            <Button
              type="button"
              className="min-h-11 w-full sm:w-auto"
              disabled={!canSend}
              onClick={() => setConfirming(true)}
            >
              <Send aria-hidden="true" className="me-2 size-4" />
              {sending ? "Enviando..." : `Enviar para ${groupCount}`}
            </Button>
          </CardContent>
        </Card>
      </div>

      <ZapiMessageHistory
        connections={connections ?? []}
        refreshKey={refreshKey}
        groupId={historyGroup}
        onGroupChange={setHistoryGroup}
      />

      <ConfirmDialog
        open={confirming}
        title={`Enviar para ${groupCount}?`}
        description="A mensagem sai nos grupos marcados, respeitando o intervalo entre envios. Depois de enviada, não dá para desfazer."
        confirmLabel="Enviar"
        onConfirm={() => void send()}
        onCancel={() => setConfirming(false)}
      />
    </div>
  );
}
