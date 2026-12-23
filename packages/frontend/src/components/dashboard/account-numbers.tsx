"use client";

import { Link2, Palette, Store, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";

import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { getContentTemplates } from "@/lib/api";
import { readMarketplaceTags, readStats } from "@/lib/shared-reads";
import { cn } from "@/lib/utils";

import { BlockError } from "./block-error";
import { CARD } from "./card-styles";
import { useLoad } from "./use-load";

interface NumberItem {
  readonly key: string;
  readonly view: string;
  readonly href: string;
  readonly icon: LucideIcon;
  readonly tone: string;
  readonly load: () => Promise<number>;
}

const ITEMS: readonly NumberItem[] = [
  {
    key: "links",
    view: "viewLinks",
    href: "/affiliate-links",
    icon: Link2,
    tone: "bg-step-1",
    load: async () => (await readStats()).totalLinks,
  },
  {
    key: "stores",
    view: "viewStores",
    href: "/affiliations",
    icon: Store,
    tone: "bg-step-2",
    load: async () => (await readMarketplaceTags()).length,
  },
  {
    key: "templates",
    view: "viewTemplates",
    href: "/automations",
    icon: Palette,
    tone: "bg-step-3",
    // shortcut: a lista do backend tem teto; trocar por um total quando a API der um.
    load: async () => (await getContentTemplates()).length,
  },
];

function NumberCard({ item }: { readonly item: NumberItem }) {
  const t = useTranslations("Overview");
  const locale = useLocale();
  const { state, retry } = useLoad(item.load);
  const Icon = item.icon;
  return (
    <Card className={CARD} aria-busy={state.status === "loading"}>
      <CardContent className="flex h-full flex-col items-start gap-2 p-card">
        <span
          aria-hidden="true"
          className={cn(
            "flex size-9 items-center justify-center rounded-full text-step-foreground",
            item.tone
          )}
        >
          <Icon className="size-5" />
        </span>
        <p className="text-sm text-muted-foreground">{t(item.key)}</p>
        {state.status === "loading" && <Skeleton className="h-9 w-16" />}
        {state.status === "error" && (
          <BlockError error={state.error} message={t("numberError")} onRetry={retry} />
        )}
        {state.status === "ready" && (
          <p className="text-3xl font-semibold text-foreground">
            {new Intl.NumberFormat(locale).format(state.data)}
          </p>
        )}
        <Link
          href={item.href}
          className="mt-auto inline-flex min-h-11 items-center text-sm font-medium underline underline-offset-4"
        >
          {t(item.view)}
        </Link>
      </CardContent>
    </Card>
  );
}

export function AccountNumbers() {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
      {ITEMS.map((item) => (
        <NumberCard key={item.key} item={item} />
      ))}
    </div>
  );
}
