import { CouponsPage } from "@/components/coupons/coupons-page";
import { DashboardShell } from "@/components/layout/dashboard-shell";

export default function DashboardCouponsPage() {
  return (
    <DashboardShell title="Cupons">
      <CouponsPage />
    </DashboardShell>
  );
}
