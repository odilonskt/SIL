import { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { ComposePage } from "@/components/compose/compose-page";
import { DashboardShell } from "@/components/layout/dashboard-shell";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("PageTitles");
  return {
    title: `${t("compose")} | SIL`,
    description: "Cole o link do produto, veja a prévia por canal e salve o rascunho do anúncio",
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
