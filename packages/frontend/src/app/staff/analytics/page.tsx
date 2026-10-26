import { RequireRole } from "@/components/auth/require-role";
import { AutomationLogsSection } from "@/components/reports/automation-logs-section";
import { ReportsPage } from "@/components/reports/reports-page";

export default function StaffAnalyticsPage() {
  return (
    <RequireRole roles={["ADMIN", "ANALYST"]}>
      <div className="space-y-6">
        <AutomationLogsSection />
        <ReportsPage />
      </div>
    </RequireRole>
  );
}
