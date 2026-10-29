import { Metadata } from "next";

import { BotsAdminPage } from "@/components/bots/bots-admin-page";
import { DashboardShell } from "@/components/layout/dashboard-shell";

export const metadata: Metadata = {
  title: "Bots | FeedBack Pro",
  description: "Bots e conexões de canal cadastrados na plataforma, com log de publicações",
};

export default function BotsPage() {
  return (
    <DashboardShell title="Bots">
      <BotsAdminPage />
    </DashboardShell>
  );
}
