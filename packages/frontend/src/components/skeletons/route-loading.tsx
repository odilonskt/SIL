import type { ComponentType } from "react";

import { getTranslations } from "next-intl/server";

import { DashboardShell } from "@/components/layout/dashboard-shell";

import type { PageSkeletonProps } from "./page-skeletons";

/**
 * Corpo comum dos `loading.tsx` das rotas autenticadas: o mesmo `DashboardShell` da tela (mesmo
 * título, para o menu e o cabeçalho não piscarem) com o esqueleto da própria tela dentro.
 */
export async function RouteLoading({
  title,
  titleKey,
  skeleton: PageSkeleton,
}: Readonly<{
  /** Título já traduzido (rotas que usam outro namespace). */
  title?: string;
  /** Chave de `PageTitles`: o mesmo título da página, no idioma atual. */
  titleKey?: string;
  skeleton: ComponentType<PageSkeletonProps>;
}>) {
  const t = await getTranslations("States");
  const tTitles = await getTranslations("PageTitles");

  return (
    <DashboardShell title={title ?? tTitles(titleKey as never)}>
      <PageSkeleton label={t("loading")} />
    </DashboardShell>
  );
}
