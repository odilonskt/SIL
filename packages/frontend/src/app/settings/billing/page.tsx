import { Suspense } from "react";

import { Metadata } from "next";

import { Header } from "@/components/Header/page";
import { BillingPage } from "@/components/settings/billing-page";

export const metadata: Metadata = {
  title: "Assinatura e pagamentos | FeedBack Pro",
  description: "Gerencie seu plano e veja seu histórico de pagamentos",
};

export default function SettingsBillingPage() {
  return (
    <div className="min-h-screen bg-background">
      <Header />
      <main className="container mx-auto px-4 py-8">
        <Suspense>
          <BillingPage />
        </Suspense>
      </main>
    </div>
  );
}
