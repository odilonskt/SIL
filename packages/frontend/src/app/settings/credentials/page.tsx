import { Metadata } from "next";

import { DashboardShell } from "@/components/layout/dashboard-shell";
import { CredentialsPage } from "@/components/settings/credentials-page";

export const metadata: Metadata = {
  title: "Credenciais | FeedBack Pro",
  description: "Gerencie suas chaves de API e IDs de afiliado",
};

export default function SettingsCredentialsPage() {
  return (
    <DashboardShell title="Credenciais">
      <CredentialsPage />
    </DashboardShell>
  );
}
