"use client";

import { useCallback, useEffect, useState } from "react";

import { useTranslations } from "next-intl";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Skeleton } from "@/components/ui/skeleton";
import api from "@/lib/api";
import { getApiErrorMessage } from "@/lib/errors";

import { PLATFORM_LABEL, type SalesPost } from "./types";

type PostAction = "approve" | "reject";

export function PendingPostsSection(): React.JSX.Element {
  const t = useTranslations("PendingPosts");
  const [confirming, setConfirming] = useState<{ post: SalesPost; action: PostAction } | null>(
    null
  );
  const [posts, setPosts] = useState<SalesPost[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [pendingId, setPendingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setIsLoading(true);
    try {
      const response = await api.get<SalesPost[]>("/automation/posts", {
        params: { status: "DRAFT" },
      });
      setPosts(response.data);
    } catch (err) {
      setError(getApiErrorMessage(err, t("loadFailed")));
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleAction = async (post: SalesPost, action: PostAction) => {
    setPendingId(post.id);
    setError("");
    try {
      await api.patch(`/automation/posts/${post.id}/${action}`);
      await load();
    } catch (err) {
      setError(getApiErrorMessage(err, t("actionFailed")));
    } finally {
      setPendingId(null);
    }
  };

  if (isLoading) {
    return <Skeleton className="h-24 rounded-lg" />;
  }

  // Sem posts pendentes: não polui a página com um card vazio.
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

        {posts.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("empty")}</p>
        ) : (
          <ul className="space-y-3">
            {posts.map((post) => (
              <li key={post.id} className="rounded-lg border border-border p-3">
                <div className="flex flex-wrap items-center gap-2">
                  {post.targets.map((target, index) => (
                    <Badge key={index} variant="outline">
                      {PLATFORM_LABEL[target.connection.platform]} · {target.connection.label}
                    </Badge>
                  ))}
                </div>
                <p className="mt-2 whitespace-pre-wrap text-sm text-muted-foreground">
                  {post.message}
                </p>
                <div className="mt-3 flex items-center gap-2">
                  <Button
                    size="sm"
                    disabled={pendingId === post.id}
                    onClick={() => {
                      setConfirming({ post, action: "approve" });
                    }}
                  >
                    {t("approve")}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className="text-destructive hover:text-destructive"
                    disabled={pendingId === post.id}
                    onClick={() => {
                      setConfirming({ post, action: "reject" });
                    }}
                  >
                    {t("reject")}
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
      <ConfirmDialog
        open={confirming !== null}
        title={t(confirming?.action === "reject" ? "rejectTitle" : "approveTitle")}
        description={
          confirming?.action === "reject"
            ? t("rejectBody")
            : t("approveBody", {
                channels:
                  confirming?.post.targets.map((target) => target.connection.label).join(", ") ??
                  "",
              })
        }
        confirmLabel={t(confirming?.action === "reject" ? "reject" : "approve")}
        destructive={confirming?.action === "reject"}
        isPending={pendingId !== null}
        onConfirm={() => {
          const current = confirming;
          setConfirming(null);
          if (current) {
            void handleAction(current.post, current.action);
          }
        }}
        onCancel={() => setConfirming(null)}
      />
    </Card>
  );
}
