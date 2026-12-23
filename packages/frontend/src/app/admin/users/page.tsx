import { getTranslations } from "next-intl/server";

import { UsersList } from "@/components/users/users-list";

export default async function AdminUsersPage() {
  const t = await getTranslations("PageTitles");
  return (
    <div className="space-y-6">
      <h2 className="text-2xl font-semibold tracking-tight">{t("users")}</h2>
      <UsersList />
    </div>
  );
}
