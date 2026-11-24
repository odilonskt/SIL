import { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { DashboardShell } from "@/components/layout/dashboard-shell";
import { NotificationsList } from "@/components/notifications/notifications-list";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("PageTitles");
  const tDesc = await getTranslations("PageDescriptions");
  return {
    title: `${t("notifications")} | SIL`,
    description: tDesc("notifications"),
  };
}

export default async function NotificationsPage() {
  const t = await getTranslations("PageTitles");
  return (
    <DashboardShell title={t("notifications")}>
      <NotificationsList />
    </DashboardShell>
  );
}
