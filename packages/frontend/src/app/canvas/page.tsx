import { getTranslations } from "next-intl/server";

import { CanvasListPage } from "@/components/canvas/canvas-list-page";
import { DashboardShell } from "@/components/layout/dashboard-shell";

export async function generateMetadata(): Promise<{ title: string }> {
  const t = await getTranslations("PageTitles");
  return { title: `${t("canvas")} | SIL` };
}

export default async function CanvasPage() {
  const t = await getTranslations("PageTitles");
  return (
    <DashboardShell title={t("canvas")}>
      <CanvasListPage />
    </DashboardShell>
  );
}
