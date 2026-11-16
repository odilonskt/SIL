import { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { DashboardShell } from "@/components/layout/dashboard-shell";
import { ProfileForm } from "@/components/profile/profile-form";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("PageTitles");
  const tDesc = await getTranslations("PageDescriptions");
  return {
    title: `${t("profile")} | SIL`,
    description: tDesc("profile"),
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
