import { getTranslations } from "next-intl/server";

import { AffiliationsPage } from "@/components/affiliations/affiliations-page";
import { DashboardShell } from "@/components/layout/dashboard-shell";

export async function generateMetadata(): Promise<{ title: string }> {
  const t = await getTranslations("Affiliations");
  return { title: `${t("title")} | SIL` };
}

export default async function Page(): Promise<React.JSX.Element> {
  const t = await getTranslations("Affiliations");
  return (
    <DashboardShell title={t("title")}>
      <AffiliationsPage />
    </DashboardShell>
  );
}
