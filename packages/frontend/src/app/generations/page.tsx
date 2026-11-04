import { getTranslations } from "next-intl/server";

import { DashboardShell } from "@/components/layout/dashboard-shell";
import { PendingFeature } from "@/components/layout/pending-feature";

export async function generateMetadata(): Promise<{ title: string }> {
  const t = await getTranslations("Pending");
  return { title: `${t("generations.title")} | SIL` };
}

export default async function Page(): Promise<React.JSX.Element> {
  const t = await getTranslations("Pending");
  return (
    <DashboardShell title={t("generations.title")}>
      <PendingFeature feature="generations" />
    </DashboardShell>
  );
}
