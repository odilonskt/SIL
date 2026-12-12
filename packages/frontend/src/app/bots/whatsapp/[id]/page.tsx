import { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { BotsSubNav } from "@/components/bots/bots-subnav";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { ZapiGroupPage } from "@/components/zapi/zapi-group-page";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("PageTitles");
  return { title: `${t("bots")} | SIL` };
}

export default async function BotsWhatsappGroupPage({
  params,
}: Readonly<{ params: Promise<{ id: string }> }>) {
  const { id } = await params;
  const t = await getTranslations("PageTitles");
  return (
    <DashboardShell title={t("bots")}>
      <BotsSubNav />
      <ZapiGroupPage connectionId={id} />
    </DashboardShell>
  );
}
