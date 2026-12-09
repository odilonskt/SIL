import { Metadata } from "next";

import { SiteFooter } from "@/components/home/site-footer";
import { SiteHeader } from "@/components/home/site-header";
import { HelpCenter } from "@/components/support/help-center";
import { HelpForm } from "@/components/support/help-form";

export const metadata: Metadata = {
  title: "Ajuda | SIL",
  description: "Central de ajuda: perguntas frequentes, documentação e chamados de suporte",
  alternates: { canonical: "/help" },
};

export default function HelpPage() {
  return (
    <div className="min-h-dvh bg-background">
      <SiteHeader />
      <main
        id="conteudo-principal"
        tabIndex={-1}
        className="container mx-auto px-4 py-16 focus:outline-none"
      >
        <HelpCenter />
        <div className="mx-auto mt-20 max-w-4xl border-t border-border pt-16">
          <HelpForm />
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
