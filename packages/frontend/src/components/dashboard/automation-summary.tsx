"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { isAxiosError } from "axios";
import Link from "next/link";
import { useTranslations } from "next-intl";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { LiveRegion } from "@/components/ui/live-region";
import { LoadError } from "@/components/ui/load-error";
import { Skeleton } from "@/components/ui/skeleton";
import {
  getAutomationPipelineSummary,
  type AutomationPipelineSummary,
  type SalesPost,
} from "@/lib/api";
import { readSalesPosts } from "@/lib/shared-reads";

import { CARD, CARD_CONTENT, CARD_HEADER } from "./card-styles";

const MAX_POSTS = 5;

type PostsState = "loading" | "error" | "plan" | "ready";

/** Bloco "Automação": 4 números do pipeline e até 5 posts recentes (sem diagrama animado). */
export function AutomationSummary() {
  const t = useTranslations("Dashboard");
  const [pipeline, setPipeline] = useState<AutomationPipelineSummary | null>(null);
  const [pipelineError, setPipelineError] = useState(false);
  const [posts, setPosts] = useState<SalesPost[]>([]);
  const [postsState, setPostsState] = useState<PostsState>("loading");

  const run = useRef({ cancelled: false });

  // `ctl` é por execução do efeito: desmontar (ou StrictMode) cancela o que ainda está em voo.
  const loadPipeline = useCallback(async (ctl: { cancelled: boolean }) => {
    setPipelineError(false);
    try {
      const data = await getAutomationPipelineSummary();
      if (!ctl.cancelled) {
        setPipeline(data);
      }
    } catch {
      if (!ctl.cancelled) {
        setPipelineError(true);
      }
    }
  }, []);

  const loadPosts = useCallback(async (ctl: { cancelled: boolean }) => {
    setPostsState("loading");
    try {
      // O backend já ordena por createdAt desc; o corte em 5 é só de exibição.
      const data = (await readSalesPosts()).slice(0, MAX_POSTS);
      if (!ctl.cancelled) {
        setPosts(data);
        setPostsState("ready");
      }
    } catch (e) {
      if (!ctl.cancelled) {
        setPostsState(isAxiosError(e) && e.response?.status === 403 ? "plan" : "error");
      }
    }
  }, []);

  useEffect(() => {
    const ctl = { cancelled: false };
    run.current = ctl;
    void loadPipeline(ctl);
    void loadPosts(ctl);
    return () => {
      ctl.cancelled = true;
    };
  }, [loadPipeline, loadPosts]);

  const numbers = [
    { key: "scheduled", label: t("automationScheduled") },
    { key: "queued", label: t("automationQueued") },
    { key: "published", label: t("automationPublished") },
    { key: "failed", label: t("automationFailed") },
  ] as const;

  let live = t("liveLoaded");
  if (postsState === "error" || pipelineError) {
    live = t("liveError");
  } else if (postsState === "loading" || !pipeline) {
    live = t("liveLoading");
  }

  let list;
  if (postsState === "loading") {
    list = <Skeleton className="h-24 w-full" />;
  } else if (postsState === "error") {
    list = (
      <LoadError
        message={t("loadError")}
        onRetry={() => void loadPosts(run.current)}
        retryLabel={t("retry")}
      />
    );
  } else if (postsState === "plan") {
    list = (
      <p className="text-sm text-muted-foreground">
        {t("planUnavailable")}{" "}
        <Link href="/settings/billing" className="font-medium text-foreground underline">
          {t("planUpgrade")}
        </Link>
      </p>
    );
  } else if (posts.length === 0) {
    list = <p className="text-sm text-muted-foreground">{t("noPosts")}</p>;
  } else {
    list = (
      <ul className="space-y-2">
        {posts.map((post) => (
          <li key={post.id} className="flex items-center justify-between gap-2 text-sm">
            <span className="min-w-0 flex-1 truncate" title={post.message}>
              {post.message}
            </span>
            <span className="flex shrink-0 items-center gap-2">
              <span className="text-xs text-muted-foreground">
                {post.targets.map((x) => x.connection.label).join(", ")}
              </span>
              <Badge variant="outline">
                {t.has(`postStatus.${post.status}`) ? t(`postStatus.${post.status}`) : post.status}
              </Badge>
            </span>
          </li>
        ))}
      </ul>
    );
  }

  return (
    <Card className={CARD}>
      <CardHeader className={CARD_HEADER}>
        <CardTitle>{t("automationTitle")}</CardTitle>
      </CardHeader>
      <CardContent className={`${CARD_CONTENT} space-y-4`}>
        <LiveRegion>{live}</LiveRegion>
        {pipelineError ? (
          <LoadError
            message={t("loadError")}
            onRetry={() => void loadPipeline(run.current)}
            retryLabel={t("retry")}
          />
        ) : (
          <dl className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            {numbers.map(({ key, label }) => (
              <div key={key}>
                <dt className="text-xs text-muted-foreground">{label}</dt>
                <dd className="text-2xl font-semibold">
                  {pipeline ? pipeline[key] : <Skeleton className="h-8 w-12" />}
                </dd>
              </div>
            ))}
          </dl>
        )}
        <div className="space-y-2">
          <h3 className="text-sm font-semibold">{t("recentPosts")}</h3>
          {list}
        </div>
      </CardContent>
    </Card>
  );
}
