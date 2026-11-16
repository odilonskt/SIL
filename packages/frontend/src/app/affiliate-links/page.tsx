import { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { AffiliateLinksList } from "@/components/affiliate-links/affiliate-links-list";
import { DashboardShell } from "@/components/layout/dashboard-shell";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("PageTitles");
  return {
    title: `${t("affiliateLinks")} | SIL`,
    description: "Gere e acompanhe seus links de afiliado por marketplace",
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
