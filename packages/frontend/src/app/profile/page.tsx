import { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { DashboardShell } from "@/components/layout/dashboard-shell";
import { ProfileForm } from "@/components/profile/profile-form";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("PageTitles");
  return {
    title: `${t("profile")} | SIL`,
    description: "Gerencie suas informações pessoais",
  };
}

export default async function ProfilePage() {
  const t = await getTranslations("PageTitles");
  return (
    <DashboardShell title={t("profile")}>
      <ProfileForm />
    </DashboardShell>
  );
}
