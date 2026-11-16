import { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { DashboardShell } from "@/components/layout/dashboard-shell";
import { UsersList } from "@/components/users/users-list";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("PageTitles");
  return {
    title: `${t("users")} | SIL`,
    description: "Gerencie contas, papéis e acesso à plataforma",
  };
}

export default async function UsersPage() {
  const t = await getTranslations("PageTitles");
  return (
    <DashboardShell title={t("users")}>
      <UsersList />
    </DashboardShell>
  );
}
