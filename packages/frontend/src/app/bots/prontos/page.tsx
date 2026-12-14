import { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { BotGalleryPage } from "@/components/bot-templates/bot-gallery-page";
import { BotsSubNav } from "@/components/bots/bots-subnav";
import { DashboardShell } from "@/components/layout/dashboard-shell";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("PageTitles");
  return { title: `${t("bots")} | SIL` };
}

export default async function BotsProntosPage() {
  const t = await getTranslations("PageTitles");
  return (
    <DashboardShell title={t("bots")}>
      <BotsSubNav />
      <BotGalleryPage />
    </DashboardShell>
  );
}
