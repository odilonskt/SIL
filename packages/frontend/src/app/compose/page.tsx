import { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { ComposePage } from "@/components/compose/compose-page";
import { DashboardShell } from "@/components/layout/dashboard-shell";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("PageTitles");
  const tDesc = await getTranslations("PageDescriptions");
  return {
    title: `${t("compose")} | SIL`,
    description: tDesc("compose"),
  };
}

export default async function ComposeRoutePage() {
  const t = await getTranslations("PageTitles");
  return (
    <DashboardShell title={t("compose")}>
      <ComposePage />
    </DashboardShell>
  );
}
