import { Suspense } from "react";

import { getTranslations } from "next-intl/server";

import { CustomerListSection } from "@/components/admin-customers/customer-list";
import { CustomerMetricsSection } from "@/components/admin-customers/customer-metrics";
import { PageHeader } from "@/components/ui/page-header";

export default async function AdminCustomersPage() {
  const t = await getTranslations("AdminCustomers");
  return (
    <div className="space-y-8">
      <div className="space-y-2">
        {/* h2: o h1 é o do DashboardShell (layout do admin). */}
        <h2 className="text-2xl font-semibold text-foreground">{t("title")}</h2>
        <PageHeader description={t("subtitle")} />
      </div>
      {/* useSearchParams exige Suspense; cada bloco carrega sozinho. */}
      <Suspense>
        <CustomerMetricsSection />
      </Suspense>
      <Suspense>
        <CustomerListSection />
      </Suspense>
    </div>
  );
}
