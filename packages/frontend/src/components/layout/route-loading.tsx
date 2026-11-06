"use client";

import { useTranslations } from "next-intl";

import { DashboardShell } from "@/components/layout/dashboard-shell";
import { Skeleton } from "@/components/ui/skeleton";

/** loading.tsx das rotas autenticadas: mesmo shell da página, para não haver salto de layout. */
export function RouteLoading({ title }: Readonly<{ title: string }>) {
  const t = useTranslations("States");

  return (
    <DashboardShell title={title}>
      <div role="status" aria-busy="true" className="space-y-4">
        <span className="sr-only">{t("loading")}</span>
        <Skeleton className="h-8 w-1/3" />
        <Skeleton className="h-4 w-2/3" />
        <Skeleton className="h-64 w-full" />
      </div>
    </DashboardShell>
  );
}
