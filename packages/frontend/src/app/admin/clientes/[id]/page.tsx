import { Suspense } from "react";

import { CustomerAnalysisView } from "@/components/admin-customers/customer-analysis";

/** Análise de um cliente (BR-ADM-003). O layout do /admin já exige ADMIN; o backend decide de verdade. */
export default async function AdminCustomerAnalysisPage({
  params,
}: Readonly<{ params: Promise<{ id: string }> }>) {
  const { id } = await params;
  return (
    // useSearchParams (período) exige Suspense.
    <Suspense>
      <CustomerAnalysisView customerId={id} />
    </Suspense>
  );
}
