import { Metadata } from "next";

import { DashboardShell } from "@/components/layout/dashboard-shell";
import { ProfileForm } from "@/components/profile/profile-form";

export const metadata: Metadata = {
  title: "Meu Perfil | FeedBack Pro",
  description: "Gerencie suas informações pessoais",
};

export default function ProfilePage() {
  return (
    <DashboardShell title="Meu Perfil">
      <ProfileForm />
    </DashboardShell>
  );
}
