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
  skeleton: PageSkeleton,
}: Readonly<{ title: string; skeleton: ComponentType<PageSkeletonProps> }>) {
  const t = await getTranslations("States");

  return (
    <DashboardShell title={title}>
      <PageSkeleton label={t("loading")} />
    </DashboardShell>
  );
}
