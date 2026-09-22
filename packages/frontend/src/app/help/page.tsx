import { Metadata } from "next";

import { SiteFooter } from "@/components/home/site-footer";
import { SiteHeader } from "@/components/home/site-header";
import { HelpCenter } from "@/components/support/help-center";
import { HelpForm } from "@/components/support/help-form";

export const metadata: Metadata = {
  title: "Ajuda | FeedBack Pro",
  description: "Central de ajuda: perguntas frequentes, documentação e chamados de suporte",
};

export default function HelpPage() {
  return (
    <div className="min-h-screen bg-background">
      <SiteHeader />
      <main className="container mx-auto px-4 py-16">
        <HelpCenter />
        <div className="mx-auto mt-20 max-w-4xl border-t border-border pt-16">
          <HelpForm />
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
