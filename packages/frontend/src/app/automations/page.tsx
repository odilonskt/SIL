import { Suspense } from "react";

import { Metadata } from "next";

import { AutomationsPage } from "@/components/automations/automations-page";
import { Header } from "@/components/Header/page";

export const metadata: Metadata = {
  title: "Automações | FeedBack Pro",
  description: "Configure a divulgação automática de links de afiliado no Telegram e WhatsApp",
};

export default function AutomationsRoutePage() {
  return (
    <div className="min-h-screen bg-background">
      <Header />
      <main className="container mx-auto px-4 py-8">
        <Suspense>
          <AutomationsPage />
        </Suspense>
      </main>
    </div>
  );
}
