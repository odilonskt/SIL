import { Metadata } from "next";

import { AffiliateLinksList } from "@/components/affiliate-links/affiliate-links-list";
import { Header } from "@/components/Header/page";

export const metadata: Metadata = {
  title: "Links de Afiliado | FeedBack Pro",
  description: "Gere e acompanhe seus links de afiliado por marketplace",
};

export default function AffiliateLinksPage() {
  return (
    <div className="min-h-screen bg-background">
      <Header />
      <main className="container mx-auto px-4 py-8">
        <AffiliateLinksList />
      </main>
    </div>
  );
}
