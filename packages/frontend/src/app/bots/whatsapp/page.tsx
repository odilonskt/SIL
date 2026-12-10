import { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { BotsSubNav } from "@/components/bots/bots-subnav";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { ZapiWhatsappPage } from "@/components/zapi/zapi-whatsapp-page";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("PageTitles");
  return { title: `${t("bots")} | SIL` };
}

export default async function BotsWhatsappPage() {
  const t = await getTranslations("PageTitles");
  return (
    <DashboardShell title={t("bots")}>
      <BotsSubNav />
      <ZapiWhatsappPage />
    </DashboardShell>
  );
}
