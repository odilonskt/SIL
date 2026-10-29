import { Metadata } from "next";

import { DashboardShell } from "@/components/layout/dashboard-shell";
import { UsersList } from "@/components/users/users-list";

export const metadata: Metadata = {
  title: "Usuários | FeedBack Pro",
  description: "Gerencie contas, papéis e acesso à plataforma",
};

export default function UsersPage() {
  return (
    <DashboardShell title="Usuários">
      <UsersList />
    </DashboardShell>
  );
}
