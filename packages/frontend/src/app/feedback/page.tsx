import { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { FeedbackList } from "@/components/feedback/feedback-list";
import { DashboardShell } from "@/components/layout/dashboard-shell";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("PageTitles");
  const tDesc = await getTranslations("PageDescriptions");
  return {
    title: `${t("feedback")} | SIL`,
    description: tDesc("feedback"),
  };
}

export default async function FeedbackPage() {
  const t = await getTranslations("PageTitles");
  return (
    <DashboardShell title={t("feedback")}>
      <FeedbackList />
    </DashboardShell>
  );
}
