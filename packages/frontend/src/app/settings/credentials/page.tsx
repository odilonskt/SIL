import { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { DashboardShell } from "@/components/layout/dashboard-shell";
import { CredentialsPage } from "@/components/settings/credentials-page";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("PageTitles");
  return {
    title: `${t("credentials")} | SIL`,
    description: "Gerencie suas chaves de API e IDs de afiliado",
  };
}

export default async function SettingsCredentialsPage() {
  const t = await getTranslations("PageTitles");
  return (
    <DashboardShell title={t("credentials")}>
      <CredentialsPage />
    </DashboardShell>
  );
}
