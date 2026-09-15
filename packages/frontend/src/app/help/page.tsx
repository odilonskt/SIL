import { Header } from "@/components/Header/page";
import { HelpForm } from "@/components/support/help-form";
import { Metadata } from "next";

export const metadata: Metadata = {
  title: "Ajuda | FeedBack Pro",
  description: "Abra um chamado de suporte e acompanhe suas solicitações",
};

export default function HelpPage() {
  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900">
      <Header />
      <main className="container mx-auto px-4 py-8">
        <HelpForm />
      </main>
    </div>
  );
}
