import { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { DashboardShell } from "@/components/layout/dashboard-shell";
import { ChangePasswordForm } from "@/components/settings/change-password-form";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("PageTitles");
  return {
    title: `${t("settings")} | SIL`,
    description: "Gerencie as configurações da sua conta",
  };
}

export default async function SettingsPage() {
  const t = await getTranslations("PageTitles");
  return (
    <DashboardShell title={t("settings")}>
      <ChangePasswordForm />
    </DashboardShell>
  );
}
