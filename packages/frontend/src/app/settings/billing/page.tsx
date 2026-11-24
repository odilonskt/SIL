import { Suspense } from "react";

import { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { DashboardShell } from "@/components/layout/dashboard-shell";
import { BillingPage } from "@/components/settings/billing-page";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("PageTitles");
  const tDesc = await getTranslations("PageDescriptions");
  return {
    title: `${t("billing")} | SIL`,
    description: tDesc("billing"),
  };
}

export default async function SettingsBillingPage() {
  const t = await getTranslations("PageTitles");
  return (
    <DashboardShell title={t("billing")}>
      <Suspense>
        <BillingPage />
      </Suspense>
    </DashboardShell>
  );
}
