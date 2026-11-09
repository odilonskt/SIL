import type { ComponentType } from "react";

import { getTranslations } from "next-intl/server";

import type { PageSkeletonProps } from "./page-skeletons";

/**
 * Corpo dos `loading.tsx` de rotas cujo layout já desenha o `DashboardShell` (admin e staff):
 * só o esqueleto do corpo, sem um segundo shell por cima do layout.
 */
export async function BodyLoading({
  skeleton: PageSkeleton,
}: Readonly<{ skeleton: ComponentType<PageSkeletonProps> }>) {
  const t = await getTranslations("States");

  return <PageSkeleton label={t("loading")} />;
}
