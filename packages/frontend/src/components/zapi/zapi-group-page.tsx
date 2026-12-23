"use client";

import { useCallback, useEffect, useState } from "react";

import { ArrowLeft, CheckCircle2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { HoverHint } from "@/components/ui/hover-hint";
import { SkeletonRegion, Skeleton } from "@/components/ui/skeleton";
import { getApiErrorMessage } from "@/lib/errors";

import { zapiApi } from "./zapi-api";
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
      setResult(await zapiApi.verifyConnection(connectionId));
    } catch (err) {
      setError(getApiErrorMessage(err, "Não foi possível verificar o grupo"));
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
        <h2 className="break-words text-2xl font-semibold tracking-tight">{connection.label}</h2>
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
          <CardTitle className="text-base">Enviar mensagem</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 text-sm">
          <p className="text-muted-foreground">
            Escreva a mensagem na central de mensagens, com este grupo já marcado, e veja o
            histórico do que foi enviado. O envio respeita os limites por hora e por dia e o horário
            de silêncio, para proteger o seu número.
          </p>
          {connection.isActive ? (
            <Link
              href={`/bots/whatsapp/mensagens?grupo=${connection.id}`}
              className={buttonVariants({ className: "min-h-11" })}
            >
              Escrever mensagem
            </Link>
          ) : (
            <p className="text-muted-foreground">
              Este grupo está pausado: ative-o para enviar mensagens.
            </p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Conferir o grupo</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 text-sm">
          <p className="text-muted-foreground">
            Confere no WhatsApp se o número continua admin e se só admins enviam mensagens.
          </p>
          <HoverHint text="Confere no WhatsApp, agora, se o número ainda é admin do grupo e se só admins enviam.">
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              disabled={busy}
              onClick={() => void verify()}
            >
              Verificar agora
            </Button>
          </HoverHint>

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
