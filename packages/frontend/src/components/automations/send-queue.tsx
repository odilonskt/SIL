"use client";

import { useCallback, useState } from "react";

import { Send } from "lucide-react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";

import { useLoad } from "@/components/dashboard/use-load";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { LoadError } from "@/components/ui/load-error";
import { PageHeader } from "@/components/ui/page-header";
import { SkeletonList, SkeletonRegion } from "@/components/ui/skeleton";
import { getSalesPostsByStatus, SALES_POSTS_LIMIT } from "@/lib/api";
import { getApiErrorMessage } from "@/lib/errors";

import type { SalesPostStatus } from "./types";

const FILTERS = ["ALL", "SCHEDULED", "DRAFT", "ASSISTED", "SENT", "FAILED", "CANCELED"] as const;
type Filter = (typeof FILTERS)[number];

const COLUMNS = ["when", "message", "channel", "state"] as const;

/** Tudo que foi criado para envio, filtrado no servidor. Aprovar e confirmar continuam na aba Campanhas. */
export function SendQueue() {
  const t = useTranslations("SendQueue");
  const [filter, setFilter] = useState<Filter>("ALL");

  return (
    <div className="space-y-4">
      <PageHeader
        description={t("description")}
        action={
          <Link href="/compose" className={buttonVariants()}>
            {t("compose")}
          </Link>
        }
      />
      <div role="group" aria-label={t("filterLabel")} className="flex flex-wrap gap-2">
        {FILTERS.map((value) => (
          <Button
            key={value}
            type="button"
            size="sm"
            variant={value === filter ? "secondary" : "outline"}
            aria-pressed={value === filter}
            onClick={() => setFilter(value)}
          >
            {t(`status.${value}`)}
          </Button>
        ))}
      </div>
      {/* key: cada filtro começa no esqueleto, sem mostrar a lista do filtro anterior. */}
      <QueueList key={filter} status={filter === "ALL" ? undefined : filter} />
    </div>
  );
}

function QueueList({ status }: Readonly<{ status?: SalesPostStatus }>) {
  const t = useTranslations("SendQueue");
  const tStates = useTranslations("States");
  const tPlatform = useTranslations("Platforms");
  const locale = useLocale();
  const load = useCallback(() => getSalesPostsByStatus(status), [status]);
  const { state, retry } = useLoad(load);

  if (state.status === "loading") {
    return (
      <SkeletonRegion label={tStates("loading")}>
        <SkeletonList count={3} />
      </SkeletonRegion>
    );
  }
  if (state.status === "error") {
    return (
      <LoadError
        message={getApiErrorMessage(state.error, t("loadError"))}
        onRetry={retry}
        retryLabel={tStates("retry")}
      />
    );
  }
  if (state.data.length === 0) {
    // A ação principal já está no topo: o vazio só explica.
    return (
      <EmptyState
        icon={Send}
        title={t(status ? "emptyFiltered" : "empty")}
        description={t("emptyHint")}
      />
    );
  }

  const date = new Intl.DateTimeFormat(locale, { dateStyle: "short", timeStyle: "short" });

  return (
    <>
      <Card>
        <CardContent className="pt-card">
          <table role="table" className="table-stack w-full text-sm">
            <thead role="rowgroup">
              <tr role="row" className="border-b border-border text-muted-foreground">
                {COLUMNS.map((column) => (
                  <th role="columnheader" key={column} className="pb-2 pe-4 text-start font-medium">
                    {t(`columns.${column}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody role="rowgroup">
              {state.data.map((post) => (
                <tr role="row" key={post.id} className="border-b border-border sm:last:border-0">
                  <td role="cell" data-label={t("columns.when")} className="py-2 pe-4 align-top">
                    <div>{date.format(new Date(post.createdAt))}</div>
                  </td>
                  <td role="cell" data-label={t("columns.message")} className="py-2 pe-4 align-top">
                    {/* Um só filho por célula: no table-stack a linha é flex e cada filho viraria coluna. */}
                    <div className="min-w-0">
                      <p className="line-clamp-3 max-w-prose whitespace-pre-wrap break-words">
                        {post.message}
                      </p>
                      {post.targets
                        .filter((target) => target.errorMessage)
                        .map((target, index) => (
                          <p key={index} className="break-words text-destructive">
                            {target.connection.label}: {target.errorMessage}
                          </p>
                        ))}
                    </div>
                  </td>
                  <td role="cell" data-label={t("columns.channel")} className="py-2 pe-4 align-top">
                    <div className="min-w-0">
                      {post.targets.length === 0
                        ? "—"
                        : post.targets.map((target, index) => (
                            <p key={index} className="break-words">
                              {tPlatform(target.connection.platform)} · {target.connection.label}
                            </p>
                          ))}
                    </div>
                  </td>
                  <td role="cell" data-label={t("columns.state")} className="py-2 align-top">
                    <div>
                      <Badge variant={post.status === "FAILED" ? "destructive" : "secondary"}>
                        {t(`status.${post.status}`)}
                      </Badge>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>
      {state.data.length === SALES_POSTS_LIMIT && (
        <p className="text-xs text-muted-foreground">{t("limit", { count: SALES_POSTS_LIMIT })}</p>
      )}
    </>
  );
}
