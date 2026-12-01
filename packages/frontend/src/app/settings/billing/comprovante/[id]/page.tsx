import { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { DashboardShell } from "@/components/layout/dashboard-shell";
import { PaymentReceipt } from "@/components/settings/payment-receipt";

export const metadata: Metadata = {
  title: "Comprovante de pagamento | SIL",
  robots: { index: false },
};

export default async function PaymentReceiptPage({
  params,
}: Readonly<{ params: Promise<{ id: string }> }>) {
  const { id } = await params;
  const t = await getTranslations("PageTitles");
  return (
    <DashboardShell title={t("billing")}>
      <PaymentReceipt paymentId={id} />
    </DashboardShell>
  );
}
