import { Metadata } from "next";

import { DashboardShell } from "@/components/layout/dashboard-shell";
import { NotificationsList } from "@/components/notifications/notifications-list";

export const metadata: Metadata = {
  title: "Notificações | FeedBack Pro",
  description: "Avisos sobre a sua conta e suas solicitações",
};

export default function NotificationsPage() {
  return (
    <DashboardShell title="Notificações">
      <NotificationsList />
    </DashboardShell>
  );
}
