import { Suspense } from "react";

import { getTranslations } from "next-intl/server";

import { CustomerListSection } from "@/components/admin-customers/customer-list";
import { CustomerMetricsSection } from "@/components/admin-customers/customer-metrics";

export default async function AdminCustomersPage() {
  const t = await getTranslations("AdminCustomers");
  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-semibold text-foreground">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("subtitle")}</p>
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
