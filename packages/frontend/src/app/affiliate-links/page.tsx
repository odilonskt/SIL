import { Metadata } from "next";

import { AffiliateLinksList } from "@/components/affiliate-links/affiliate-links-list";
import { DashboardShell } from "@/components/layout/dashboard-shell";

export const metadata: Metadata = {
  title: "Links de Afiliado | FeedBack Pro",
  description: "Gere e acompanhe seus links de afiliado por marketplace",
};

export default function AffiliateLinksPage() {
  return (
    <DashboardShell title="Links de Afiliado">
      <AffiliateLinksList />
    </DashboardShell>
  );
}
