"use client";

import { useCallback, useEffect, useState } from "react";

import { ArrowLeft, CheckCircle2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { HoverHint } from "@/components/ui/hover-hint";
import { SkeletonRegion, Skeleton } from "@/components/ui/skeleton";
import { getApiErrorMessage } from "@/lib/errors";

import { getRetryAfterSeconds, zapiApi } from "./zapi-api";
import type { VerifyResult, ZapiConnection } from "./zapi-types";

interface ZapiGroupPageProps {
  readonly connectionId: string;
}

/** Página de um grupo conectado: situação, conferência no WhatsApp e remoção. */
export function ZapiGroupPage({ connectionId }: Readonly<ZapiGroupPageProps>): React.JSX.Element {
  const router = useRouter();
  const [connection, setConnection] = useState<ZapiConnection | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [result, setResult] = useState<VerifyResult | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmingRemove, setConfirmingRemove] = useState(false);
  // Intervalo entre verificações: o servidor define `total`; a tela só conta `left` para baixo.
  const [cooldown, setCooldown] = useState({ total: 0, left: 0 });

  // Um tique por segundo enquanto a barra roda; ao zerar, o botão volta sozinho.
  useEffect(() => {
    if (cooldown.left <= 0) {
      return;
    }
    const id = window.setTimeout(() => setCooldown((c) => ({ ...c, left: c.left - 1 })), 1000);
    return () => window.clearTimeout(id);
  }, [cooldown.left]);

  const startCooldown = (seconds: number) => setCooldown({ total: seconds, left: seconds });

  const load = useCallback(async () => {
    setError("");
    try {
      const all = await zapiApi.listConnections();
      const found = all.find((item) => item.id === connectionId) ?? null;
      setConnection(found);
      setNotFound(found === null);
    } catch (err) {
      setError(getApiErrorMessage(err, "Não foi possível carregar este grupo"));
    }
  }, [connectionId]);

  useEffect(() => {
    void load();
  }, [load]);

  const verify = async () => {
    setBusy(true);
    setError("");
    try {
      const verified = await zapiApi.verifyConnection(connectionId);
      setResult(verified);
      startCooldown(verified.retryAfterSeconds);
    } catch (err) {
      // 429: o servidor ainda está no intervalo; a barra mostra quanto falta, sem mensagem de erro.
      const wait = getRetryAfterSeconds(err);
      if (wait) {
        startCooldown(wait);
      } else {
        setError(getApiErrorMessage(err, "Não foi possível verificar o grupo"));
      }
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    setConfirmingRemove(false);
    setBusy(true);
    setError("");
    try {
      await zapiApi.removeConnection(connectionId);
      router.push("/bots/whatsapp");
    } catch (err) {
      setError(getApiErrorMessage(err, "Não foi possível remover o grupo"));
      setBusy(false);
    }
  };

  const back = (
    <Link
      href="/bots/whatsapp"
      className="inline-flex min-h-11 items-center gap-2 text-sm text-muted-foreground underline-offset-4 hover:underline"
    >
      <ArrowLeft aria-hidden="true" className="size-4" />
      WhatsApp em grupos
    </Link>
  );

  if (notFound) {
    return (
      <div className="mx-auto max-w-2xl space-y-6">
        {back}
        <Alert role="alert">
          <AlertDescription>Este grupo não está mais conectado.</AlertDescription>
        </Alert>
      </div>
    );
  }

  if (!connection) {
    return (
      <div className="mx-auto max-w-2xl space-y-6">
        {back}
        {error ? (
          <Alert variant="destructive" role="alert">
            <AlertDescription className="space-y-3">
              <p>{error}</p>
              <Button type="button" variant="outline" size="sm" onClick={() => void load()}>
                Tentar de novo
              </Button>
            </AlertDescription>
          </Alert>
        ) : (
          <SkeletonRegion label="Carregando grupo">
            <Skeleton className="h-40 w-full" />
          </SkeletonRegion>
        )}
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      {back}

      <header className="space-y-2">
        <h1 className="text-2xl font-semibold tracking-tight">{connection.label}</h1>
        <Badge variant={connection.isActive ? "secondary" : "outline"}>
          {connection.isActive ? "Ativo" : "Pausado"}
        </Badge>
      </header>

      {error && (
        <Alert variant="destructive" role="alert">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Conferir o grupo</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 text-sm">
          <p className="text-muted-foreground">
            Confere no WhatsApp se o número continua admin e se só admins enviam mensagens.
          </p>
          <div className="space-y-2">
            {cooldown.left > 0 && (
              <div className="space-y-1">
                <div
                  role="progressbar"
                  aria-label="Tempo até a próxima verificação"
                  aria-valuemin={0}
                  aria-valuemax={cooldown.total}
                  aria-valuenow={cooldown.total - cooldown.left}
                  aria-valuetext={`faltam ${cooldown.left} segundos`}
                  className="h-1.5 w-full overflow-hidden rounded-full bg-muted"
                >
                  <div
                    className="h-full bg-primary transition-[width] duration-1000 ease-linear motion-reduce:transition-none"
                    style={{
                      width: `${((cooldown.total - cooldown.left) / cooldown.total) * 100}%`,
                    }}
                  />
                </div>
                <p className="text-xs text-muted-foreground">
                  Próxima verificação em {cooldown.left} s
                </p>
              </div>
            )}
            <HoverHint text="Confere no WhatsApp, agora, se o número ainda é admin do grupo e se só admins enviam.">
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                disabled={busy || cooldown.left > 0}
                onClick={() => void verify()}
              >
                Verificar agora
              </Button>
            </HoverHint>
          </div>

          <div role="status" aria-live="polite">
            {result?.approved && (
              <p className="flex items-center gap-2 font-medium">
                <CheckCircle2 aria-hidden="true" className="size-4" />
                Grupo aprovado: pode publicar.
              </p>
            )}
            {result && !result.approved && (
              <ul className="list-disc space-y-1 ps-5 text-destructive">
                {result.problems.map((problem) => (
                  <li key={problem.code}>{problem.message}</li>
                ))}
              </ul>
            )}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Remover grupo</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm">
          <p className="text-muted-foreground">
            O sistema deixa de publicar neste grupo. Você pode conectá-lo de novo depois.
          </p>
          <HoverHint text="Para de publicar neste grupo. Você pode conectá-lo de novo depois.">
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              disabled={busy}
              onClick={() => setConfirmingRemove(true)}
            >
              Remover este grupo
            </Button>
          </HoverHint>
        </CardContent>
      </Card>

      <ConfirmDialog
        open={confirmingRemove}
        title="Remover este grupo?"
        description={`"${connection.label}" deixa de receber publicações.`}
        confirmLabel="Remover"
        destructive
        onConfirm={() => void remove()}
        onCancel={() => setConfirmingRemove(false)}
      />
    </div>
  );
}
