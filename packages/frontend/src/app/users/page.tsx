import { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { RequireRole } from "@/components/auth/require-role";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { UsersList } from "@/components/users/users-list";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("PageTitles");
  const tDesc = await getTranslations("PageDescriptions");
  return {
    title: `${t("users")} | SIL`,
    description: tDesc("users"),
  };
}

/** Gestão de usuários: só ADMIN vê a página; o backend recusa a listagem para USER e a edição para quem não é ADMIN. */
export default async function UsersPage() {
  const t = await getTranslations("PageTitles");
  return (
    <DashboardShell title={t("users")}>
      <RequireRole roles={["ADMIN"]}>
        <UsersList />
      </RequireRole>
    </DashboardShell>
  );
}
