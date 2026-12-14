import { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { BotsSubNav } from "@/components/bots/bots-subnav";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { ZapiMessagesPage } from "@/components/zapi/zapi-messages-page";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("PageTitles");
  return { title: `${t("bots")} | SIL` };
}

export default async function BotsWhatsappMessagesPage({
  searchParams,
}: Readonly<{ searchParams: Promise<{ grupo?: string }> }>) {
  const t = await getTranslations("PageTitles");
  const { grupo } = await searchParams;
  return (
    <DashboardShell title={t("bots")}>
      <BotsSubNav />
      <ZapiMessagesPage initialGroupId={grupo} />
    </DashboardShell>
  );
}
