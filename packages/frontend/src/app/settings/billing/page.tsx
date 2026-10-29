import { Suspense } from "react";

import { Metadata } from "next";

import { DashboardShell } from "@/components/layout/dashboard-shell";
import { BillingPage } from "@/components/settings/billing-page";

export const metadata: Metadata = {
  title: "Assinatura e pagamentos | FeedBack Pro",
  description: "Gerencie seu plano e veja seu histórico de pagamentos",
};

export default function SettingsBillingPage() {
  return (
    <DashboardShell title="Assinatura e pagamentos">
      <Suspense>
        <BillingPage />
      </Suspense>
    </DashboardShell>
  );
}
