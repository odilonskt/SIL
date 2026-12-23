"use client";

import { useCallback, useState } from "react";

import { useLocale, useTranslations } from "next-intl";

import { useLoad } from "@/components/dashboard/use-load";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { LoadError } from "@/components/ui/load-error";
import { Skeleton, SkeletonRegion } from "@/components/ui/skeleton";
import { getApiErrorMessage } from "@/lib/errors";

import { monitorApi, type Monitor } from "./monitor-api";

const KNOWN_REASONS = new Set([
  "EXPIRED",
  "QUEUE_FULL",
  "INVALID_URL",
  "UNSUPPORTED_STORE",
  "STORE_NOT_ACCEPTED",
  "NO_KEYWORD_MATCH",
  "BELOW_MIN_DISCOUNT",
  "PRODUCT_UNAVAILABLE",
  "NO_AFFILIATE_LINK",
  "PLAN_LIMIT",
  "PLAN_DAILY_LIMIT",
]);

const reasonKey = (reason: string) => `reason.${KNOWN_REASONS.has(reason) ? reason : "OTHER"}`;

/** A URL da oferta veio de terceiros: aparece como texto, nunca como link clicável. */
const shortUrl = (url: string) => url.replace(/^https?:\/\//i, "").split(/[?#]/)[0];

type Done = "paused" | "resumed" | "deleted";

export function MonitorCard({
  monitor,
  onChanged,
}: Readonly<{ monitor: Monitor; onChanged: (done: Done) => void }>) {
  const t = useTranslations("Monitor");
  const tStates = useTranslations("States");
  const tPlatform = useTranslations("Platforms");
  const locale = useLocale();
  const load = useCallback(() => monitorApi.dashboard(monitor.id), [monitor.id]);
  const { state, retry } = useLoad(load);
  const [isPending, setIsPending] = useState(false);
  const [isConfirming, setIsConfirming] = useState(false);
  const [error, setError] = useState("");

  const run = async (action: (id: string) => Promise<void>, done: Done) => {
    if (isPending) {
      return;
    }
    setIsPending(true);
    setError("");
    try {
      await action(monitor.id);
      onChanged(done);
    } catch (err) {
      setError(getApiErrorMessage(err, t("actionError")));
    } finally {
      setIsPending(false);
      setIsConfirming(false);
    }
  };

  const date = new Intl.DateTimeFormat(locale, { dateStyle: "short", timeStyle: "short" });
  const isActive = monitor.status === "ACTIVE";

  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 space-y-0 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 space-y-2">
          <CardTitle className="break-words text-xl">{monitor.name}</CardTitle>
          <div className="flex flex-wrap gap-2">
            <Badge variant={monitor.status === "PAUSED_BY_GUARD" ? "destructive" : "secondary"}>
              {t(`status.${monitor.status}`)}
            </Badge>
            <Badge variant="outline">{tPlatform(monitor.destinationPlatform)}</Badge>
            <Badge variant="outline">
              {t("every", { minutes: Math.round(monitor.intervalSeconds / 60) })}
            </Badge>
          </div>
        </div>
        <div className="flex shrink-0 gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            // aria-disabled em vez de disabled: o botão não perde o foco enquanto a ação roda.
            aria-disabled={isPending}
            aria-label={t(isActive ? "pauseNamed" : "resumeNamed", { name: monitor.name })}
            onClick={() =>
              void (isActive ? run(monitorApi.pause, "paused") : run(monitorApi.resume, "resumed"))
            }
          >
            {t(isActive ? "pause" : "resume")}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="text-destructive"
            disabled={isPending}
            aria-label={t("deleteNamed", { name: monitor.name })}
            onClick={() => setIsConfirming(true)}
          >
            {t("delete")}
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        <ul className="space-y-1">
          {monitor.sources.map((source) => (
            <li key={source.id} className="flex flex-wrap items-center gap-2 text-sm">
              <span className="min-w-0 break-all">
                {source.url ? shortUrl(source.url) : t("whatsappGroup")}
              </span>
              {source.status !== "ACTIVE" && (
                <Badge variant="destructive">{t(`sourceStatus.${source.status}`)}</Badge>
              )}
            </li>
          ))}
        </ul>

        {state.status === "loading" && (
          <SkeletonRegion label={tStates("loading")}>
            <Skeleton className="h-24 w-full" />
          </SkeletonRegion>
        )}
        {state.status === "error" && (
          <LoadError
            message={getApiErrorMessage(state.error, t("loadError"))}
            onRetry={retry}
            retryLabel={tStates("retry")}
          />
        )}
        {state.status === "ready" && (
          <>
            {isActive && state.data.currentHold && (
              <p className="text-sm text-muted-foreground">{t(`hold.${state.data.currentHold}`)}</p>
            )}
            <div>
              <p className="text-xs text-muted-foreground">{t("last24h")}</p>
              <dl className="mt-1 grid grid-cols-3 gap-4">
                {[
                  ["found", Object.values(state.data.last24h).reduce((sum, n) => sum + n, 0)],
                  ["published", state.data.last24h.PUBLISHED ?? 0],
                  ["discarded", state.data.last24h.DISCARDED ?? 0],
                ].map(([key, value]) => (
                  <div key={key} className="min-w-0">
                    <dt className="break-words text-sm text-muted-foreground">
                      {t(`counts.${key}`)}
                    </dt>
                    <dd className="text-2xl font-semibold">{value}</dd>
                  </div>
                ))}
              </dl>
            </div>
            {state.data.recentOffers.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t("noOffers")}</p>
            ) : (
              <details>
                {/* content-center, não flex: mantém o marcador do <summary>. */}
                <summary className="min-h-11 cursor-pointer content-center text-sm font-medium">
                  {t("recentOffers", { count: state.data.recentOffers.length })}
                </summary>
                <ul className="mt-2 space-y-2">
                  {state.data.recentOffers.map((offer) => (
                    <li key={offer.id} className="rounded-md border border-border p-3 text-sm">
                      <p className="break-all">{shortUrl(offer.url)}</p>
                      <p className="text-xs text-muted-foreground">
                        {t(`offerStatus.${offer.status}`)}
                        {offer.discardReason && `: ${t(reasonKey(offer.discardReason))}`}
                        {" · "}
                        {date.format(new Date(offer.createdAt))}
                      </p>
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </>
        )}
      </CardContent>
      <ConfirmDialog
        open={isConfirming}
        title={t("deleteTitle")}
        description={t("deleteDescription", { name: monitor.name })}
        confirmLabel={t("deleteConfirm")}
        destructive
        isPending={isPending}
        onConfirm={() => void run(monitorApi.remove, "deleted")}
        onCancel={() => setIsConfirming(false)}
      />
    </Card>
  );
}
