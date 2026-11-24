"use client";

import { useCallback, useEffect, useState } from "react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import api from "@/lib/api";
import { getApiErrorMessage, getApiErrorStatus } from "@/lib/errors";

import { PLATFORM_LABEL, type SalesPost, type SalesPostStatus } from "./types";

interface AssistedTarget {
  id: string;
  status: SalesPostStatus;
  connection: SalesPost["targets"][number]["connection"];
  assisted?: { text: string; waMeUrl: string };
}

interface AssistedPost extends Omit<SalesPost, "targets"> {
  targets: AssistedTarget[];
}

const CONFIRM_ERRORS: Record<number, string> = {
  404: "Destino não encontrado. Atualize a página.",
  409: "Este envio já foi confirmado.",
};

/** Posts em modo assistido: a pessoa envia pelo próprio WhatsApp e confirma aqui. */
export function AssistedPostsSection(): React.JSX.Element {
  const [posts, setPosts] = useState<AssistedPost[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      // A listagem não traz `assisted` nem o id do destino: o detalhe sim.
      const list = await api.get<SalesPost[]>("/automation/posts", {
        params: { status: "ASSISTED" },
      });
      const details = await Promise.all(
        list.data.map(async (p) => (await api.get<AssistedPost>(`/automation/posts/${p.id}`)).data)
      );
      setPosts(details);
    } catch (err) {
      setError(getApiErrorMessage(err, "Erro ao carregar os envios assistidos"));
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const copy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
    } catch {
      setError("Não foi possível copiar. Selecione o texto e copie manualmente.");
    }
  };

  const confirm = async (postId: string, targetId: string) => {
    if (confirmingId) {
      return;
    } // evita confirmar duas vezes com clique duplo
    setConfirmingId(targetId);
    setError("");
    try {
      await api.post(`/automation/posts/${postId}/targets/${targetId}/confirm-sent`);
      await load();
    } catch (err) {
      const status = getApiErrorStatus(err);
      setError(
        (status === undefined ? undefined : CONFIRM_ERRORS[status]) ??
          getApiErrorMessage(err, "Erro ao confirmar o envio")
      );
      if (status === 404 || status === 409) {
        await load();
      }
    } finally {
      setConfirmingId(null);
    }
  };

  if (isLoading) {
    return <Skeleton className="h-24 rounded-lg" />;
  }
  if (posts.length === 0 && !error) {
    return <></>;
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Aguardando você enviar</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
        <p className="text-xs text-muted-foreground">
          O sistema não publica nestes grupos. Abra no WhatsApp, escolha o grupo, envie e depois
          confirme aqui.
        </p>
        <ul className="space-y-3">
          {posts.flatMap((post) =>
            post.targets
              .filter((t) => t.status === "ASSISTED" && t.assisted)
              .map((t) => (
                <li key={t.id} className="rounded-lg border border-border p-3">
                  <Badge variant="outline">
                    {PLATFORM_LABEL[t.connection.platform]} · {t.connection.label}
                  </Badge>
                  <p className="mt-2 whitespace-pre-wrap text-sm text-muted-foreground">
                    {t.assisted?.text}
                  </p>
                  {post.imageUrl && (
                    <p className="mt-2 text-xs text-muted-foreground">
                      A imagem não vai no link: baixe-a e anexe na conversa.{" "}
                      <a
                        href={post.imageUrl}
                        download
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-foreground underline underline-offset-4"
                      >
                        Baixar imagem
                      </a>
                    </p>
                  )}
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <a
                      href={t.assisted?.waMeUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={buttonVariants({ size: "sm" })}
                    >
                      Abrir no WhatsApp
                    </a>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => void copy(t.id, t.assisted?.text ?? "")}
                    >
                      {copiedId === t.id ? "Copiado" : "Copiar"}
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={confirmingId !== null}
                      onClick={() => void confirm(post.id, t.id)}
                    >
                      Já enviei
                    </Button>
                  </div>
                </li>
              ))
          )}
        </ul>
      </CardContent>
    </Card>
  );
}
