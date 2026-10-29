import { Metadata } from "next";

import { DashboardShell } from "@/components/layout/dashboard-shell";
import { ReportsPage } from "@/components/reports/reports-page";

export const metadata: Metadata = {
  title: "Relatórios | FeedBack Pro",
  description: "Acompanhe o desempenho dos seus links de afiliado e da plataforma",
};

export default function ReportsRoutePage() {
  return (
    <DashboardShell title="Relatórios">
      <ReportsPage />
    </DashboardShell>
  );
}
