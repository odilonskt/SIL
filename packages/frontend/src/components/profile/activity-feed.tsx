"use client";

import { useCallback, useEffect, useState } from "react";

import {
  CreditCard,
  KeyRound,
  Link2,
  Loader2,
  MessageCircle,
  Send,
  type LucideIcon,
} from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { LoadError } from "@/components/ui/load-error";
import { SkeletonList } from "@/components/ui/skeleton";
import { getMyActivity } from "@/lib/api";
import { cn } from "@/lib/utils";

interface ActivityItem {
  id: string;
  action: string;
  entity: string;
  entityId: string | null;
  createdAt: string;
}

const PAGE_SIZE = 10;

const ACTION_ICONS: Record<string, LucideIcon> = {
  AFFILIATE_LINK_GENERATED: Link2,
  AUTOMATION_STARTED: Send,
  AUTOMATION_FAILED: Send,
  API_KEY_CREATED: KeyRound,
  API_KEY_REVOKED: KeyRound,
  PAYMENT_CONFIRMED: CreditCard,
  TELEGRAM_LINKED: Send,
  TELEGRAM_UNLINKED: Send,
  SUPPORT_TICKET_CREATED: MessageCircle,
  SUPPORT_TICKET_UPDATED: MessageCircle,
};

const RELATIVE_UNITS: ReadonlyArray<readonly [Intl.RelativeTimeFormatUnit, number]> = [
  ["year", 31_536_000],
  ["month", 2_592_000],
  ["day", 86_400],
  ["hour", 3600],
  ["minute", 60],
  ["second", 1],
];

/** "há 2 dias" / "2 days ago" no idioma atual, sem tabela de locales do date-fns. */
function relativeTime(iso: string, locale: string): string {
  const seconds = (new Date(iso).getTime() - Date.now()) / 1000;
  const [unit, size] =
    RELATIVE_UNITS.find(([, secs]) => Math.abs(seconds) >= secs) ?? RELATIVE_UNITS[5];
  return new Intl.RelativeTimeFormat(locale, { numeric: "always" }).format(
    Math.round(seconds / size),
    unit
  );
}

export function ActivityFeed({ className }: Readonly<{ className?: string }>) {
  const t = useTranslations("Activity");
  const locale = useLocale();
  const [items, setItems] = useState<ActivityItem[] | null>(null);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState(false);

  const loadFirstPage = useCallback(() => {
    setLoadError(false);
    getMyActivity(1, PAGE_SIZE)
      .then((res) => {
        setItems(res.items);
        setPage(res.meta.page);
        setTotalPages(res.meta.totalPages);
      })
      .catch(() => setLoadError(true));
  }, []);

  useEffect(() => {
    loadFirstPage();
  }, [loadFirstPage]);

  const loadMore = useCallback(async () => {
    setIsLoadingMore(true);
    setLoadMoreError(false);
    try {
      const nextPage = page + 1;
      const res = await getMyActivity(nextPage, PAGE_SIZE);
      setItems((prev) => [...(prev ?? []), ...res.items]);
      setPage(res.meta.page);
      setTotalPages(res.meta.totalPages);
    } catch {
      // A lista atual continua exibida; o aviso abaixo permite nova tentativa.
      setLoadMoreError(true);
    } finally {
      setIsLoadingMore(false);
    }
  }, [page]);

  return (
    <Card className={cn("rounded-3xl", className)}>
      <CardHeader>
        <CardTitle className="text-lg">{t("title")}</CardTitle>
      </CardHeader>
      <CardContent aria-busy={items === null && !loadError}>
        {renderItems()}

        {loadMoreError && (
          <Alert variant="destructive" className="mt-4">
            <AlertDescription>{t("loadMoreError")}</AlertDescription>
          </Alert>
        )}

        {items && items.length > 0 && page < totalPages && (
          <Button
            variant="outline"
            size="sm"
            className="mt-4 w-full"
            onClick={() => {
              void loadMore();
            }}
            disabled={isLoadingMore}
          >
            {isLoadingMore ? (
              <>
                <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                {t("loading")}
              </>
            ) : (
              t("loadMore")
            )}
          </Button>
        )}
      </CardContent>
    </Card>
  );

  function renderItems(): React.JSX.Element {
    if (loadError) {
      return <LoadError message={t("loadError")} onRetry={loadFirstPage} />;
    }
    if (items === null) {
      return <SkeletonList variant="divided" count={3} />;
    }
    if (items.length === 0) {
      return <p className="text-sm text-muted-foreground">{t("empty")}</p>;
    }
    return (
      <ul className="space-y-1">
        {items.map((item) => {
          const label = t.has(`actions.${item.action}`) ? t(`actions.${item.action}`) : item.action;
          const Icon = ACTION_ICONS[item.action] ?? Link2;
          return (
            <li
              key={item.id}
              className="flex items-center gap-3 rounded-lg px-2 py-2.5 transition-colors hover:bg-muted"
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-muted">
                <Icon className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1 truncate text-sm">{label}</span>
              <time dateTime={item.createdAt} className="shrink-0 text-xs text-muted-foreground">
                {relativeTime(item.createdAt, locale)}
              </time>
            </li>
          );
        })}
      </ul>
    );
  }
}
