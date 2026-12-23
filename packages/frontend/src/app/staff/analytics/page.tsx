import { getTranslations } from "next-intl/server";

import { RequireRole } from "@/components/auth/require-role";
import { AutomationLogsSection } from "@/components/reports/automation-logs-section";
import { ReportsPage } from "@/components/reports/reports-page";

export default async function StaffAnalyticsPage() {
  const t = await getTranslations("PageTitles");
  return (
    <RequireRole roles={["ADMIN", "ANALYST"]}>
      <div className="space-y-6">
        <AutomationLogsSection />
        <h2 className="text-2xl font-semibold tracking-tight">{t("reports")}</h2>
        <ReportsPage />
      </div>
    </RequireRole>
  );
}
