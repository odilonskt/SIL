"use client";

import { useCallback, useEffect, useState } from "react";

import { useTranslations } from "next-intl";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import api from "@/lib/api";
import { getApiErrorMessage, getApiErrorStatus } from "@/lib/errors";
import { safeHttpsUrl } from "@/lib/safe-redirect";

import type { SalesPost, SalesPostStatus } from "./types";

const WA_HOSTS = ["wa.me"];

interface AssistedTarget {
  id: string;
  status: SalesPostStatus;
  connection: SalesPost["targets"][number]["connection"];
  assisted?: { text: string; waMeUrl: string };
}

interface AssistedPost extends Omit<SalesPost, "targets"> {
  targets: AssistedTarget[];
}

/** Posts em modo assistido: a pessoa envia pelo próprio WhatsApp e confirma aqui. */
export function AssistedPostsSection(): React.JSX.Element {
  const t = useTranslations("AssistedPosts");
  const tPlatform = useTranslations("Platforms");
  const confirmErrors: Record<number, string> = {
    404: t("targetNotFound"),
    409: t("alreadyConfirmed"),
  };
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
        list.data.map(async (p) => (await api.get<AssistedPost>(`/automation/posts/${p.id}`)).data),
      );
      setPosts(details);
    } catch (err) {
      setError(getApiErrorMessage(err, t("loadError")));
    } finally {
      setIsLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);

  const copy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
    } catch {
      setError(t("copyError"));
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
        (status === undefined ? undefined : confirmErrors[status]) ??
          getApiErrorMessage(err, t("confirmError")),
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
        <CardTitle className="text-lg">{t("title")}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
        <p className="text-xs text-muted-foreground">{t("intro")}</p>
        <ul className="space-y-3">
          {posts.flatMap((post) => {
            const imageHref = safeHttpsUrl(post.imageUrl);
            return post.targets
              .filter((target) => target.status === "ASSISTED" && target.assisted)
              .map((target) => {
                const waHref = safeHttpsUrl(target.assisted?.waMeUrl, WA_HOSTS);
                return (
                  <li key={target.id} className="rounded-lg border border-border p-3">
                    <Badge variant="outline">
                      {tPlatform(target.connection.platform)} · {target.connection.label}
                    </Badge>
                    <p className="mt-2 whitespace-pre-wrap text-sm text-muted-foreground">
                      {target.assisted?.text}
                    </p>
                    {imageHref && (
                      <p className="mt-2 text-xs text-muted-foreground">
                        {t("imageNote")}{" "}
                        <a
                          href={imageHref}
                          download
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-foreground underline underline-offset-4"
                        >
                          {t("downloadImage")}
                        </a>
                      </p>
                    )}
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      {waHref && (
                        <a
                          href={waHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={buttonVariants({ size: "sm" })}
                        >
                          {t("openWhatsapp")}
                        </a>
                      )}
                      <Button
                        variant={waHref ? "outline" : "default"}
                        size="sm"
                        onClick={() => void copy(target.id, target.assisted?.text ?? "")}
                      >
                        {copiedId === target.id ? t("copied") : t("copy")}
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={confirmingId !== null}
                        onClick={() => void confirm(post.id, target.id)}
                      >
                        {t("sent")}
                      </Button>
                    </div>
                    {!waHref && (
                      <p role="status" className="mt-2 text-xs text-muted-foreground">
                        {t("linkUnavailable")}
                      </p>
                    )}
                  </li>
                );
              });
          })}
        </ul>
      </CardContent>
    </Card>
  );
}
