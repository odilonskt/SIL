import { Metadata } from "next";

import { Header } from "@/components/Header/page";
import { ReportsPage } from "@/components/reports/reports-page";

export const metadata: Metadata = {
  title: "Relatórios | FeedBack Pro",
  description: "Acompanhe o desempenho dos seus links de afiliado e da plataforma",
};

export default function ReportsRoutePage() {
  return (
    <div className="min-h-screen bg-background">
      <Header />
      <main className="container mx-auto px-4 py-8">
        <ReportsPage />
      </main>
    </div>
  );
}
