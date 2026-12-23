import { getTranslations } from "next-intl/server";

import { BotsAdminPage as BotsAdminSection } from "@/components/bots/bots-admin-page";

export default async function AdminBotsPage() {
  const t = await getTranslations("PageTitles");
  return (
    <div className="space-y-6">
      <h2 className="text-2xl font-semibold tracking-tight">{t("bots")}</h2>
      <BotsAdminSection />
    </div>
  );
}
