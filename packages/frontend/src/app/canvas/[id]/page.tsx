import { getTranslations } from "next-intl/server";

import { CanvasEditorPage } from "@/components/canvas/canvas-editor-page";
import { DashboardShell } from "@/components/layout/dashboard-shell";

export async function generateMetadata(): Promise<{ title: string }> {
  const t = await getTranslations("PageTitles");
  return { title: `${t("canvas")} | SIL` };
}

export default async function CanvasDesignPage({
  params,
}: Readonly<{ params: Promise<{ id: string }> }>) {
  const { id } = await params;
  const t = await getTranslations("PageTitles");
  return (
    <DashboardShell title={t("canvas")}>
      <CanvasEditorPage designId={id} />
    </DashboardShell>
  );
}
