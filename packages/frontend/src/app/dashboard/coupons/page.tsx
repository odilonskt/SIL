import { getTranslations } from "next-intl/server";

import { CouponsPage } from "@/components/coupons/coupons-page";
import { DashboardShell } from "@/components/layout/dashboard-shell";

export default async function DashboardCouponsPage() {
  const t = await getTranslations("PageTitles");
  return (
    <DashboardShell title={t("dashboardCoupons")}>
      <CouponsPage />
    </DashboardShell>
  );
}
