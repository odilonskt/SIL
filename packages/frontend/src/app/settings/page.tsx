import { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { DashboardShell } from "@/components/layout/dashboard-shell";
import { ChangePasswordForm } from "@/components/settings/change-password-form";
import { ChannelSignatureCard } from "@/components/settings/channel-signature-card";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("PageTitles");
  const tDesc = await getTranslations("PageDescriptions");
  return {
    title: `${t("settings")} | SIL`,
    description: tDesc("settings"),
  };
}

export default async function SettingsPage() {
  const t = await getTranslations("PageTitles");
  return (
    <DashboardShell title={t("settings")}>
      <ChangePasswordForm />
      <ChannelSignatureCard />
    </DashboardShell>
  );
}
