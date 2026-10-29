import { DashboardShell } from "@/components/layout/dashboard-shell";
import { LoadingSkeleton } from "@/components/layout/loading-skeleton";

export default function Loading() {
  return (
    <DashboardShell title="Dashboard">
      <div aria-busy="true">
        <LoadingSkeleton />
      </div>
    </DashboardShell>
  );
}
