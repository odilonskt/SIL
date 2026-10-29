import { Metadata } from "next";

import { DashboardShell } from "@/components/layout/dashboard-shell";
import { ChangePasswordForm } from "@/components/settings/change-password-form";

export const metadata: Metadata = {
  title: "Configurações | FeedBack Pro",
  description: "Gerencie as configurações da sua conta",
};

export default function SettingsPage() {
  return (
    <DashboardShell title="Configurações">
      <ChangePasswordForm />
    </DashboardShell>
  );
}
