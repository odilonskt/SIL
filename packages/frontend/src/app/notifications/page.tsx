import { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { DashboardShell } from "@/components/layout/dashboard-shell";
import { NotificationsList } from "@/components/notifications/notifications-list";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("PageTitles");
  return {
    title: `${t("notifications")} | SIL`,
    description: "Avisos sobre a sua conta e suas solicitações",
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
