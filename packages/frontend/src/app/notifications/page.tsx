import { Metadata } from "next";

import { Header } from "@/components/Header/page";
import { NotificationsList } from "@/components/notifications/notifications-list";

export const metadata: Metadata = {
  title: "Notificações | FeedBack Pro",
  description: "Avisos sobre a sua conta e suas solicitações",
};

export default function NotificationsPage() {
  return (
    <div className="min-h-screen bg-background">
      <Header />
      <main className="container mx-auto px-4 py-8">
        <NotificationsList />
      </main>
    </div>
  );
}
