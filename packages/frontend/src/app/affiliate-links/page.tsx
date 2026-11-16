import { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { AffiliateLinksList } from "@/components/affiliate-links/affiliate-links-list";
import { DashboardShell } from "@/components/layout/dashboard-shell";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("PageTitles");
  const tDesc = await getTranslations("PageDescriptions");
  return {
    title: `${t("affiliateLinks")} | SIL`,
    description: tDesc("affiliateLinks"),
  };
}

export default async function AffiliateLinksPage() {
  const t = await getTranslations("PageTitles");
  return (
    <DashboardShell title={t("affiliateLinks")}>
      <AffiliateLinksList />
    </DashboardShell>
  );
}
