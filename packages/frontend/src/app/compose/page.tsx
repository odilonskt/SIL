import { Metadata } from "next";

import { ComposePage } from "@/components/compose/compose-page";
import { DashboardShell } from "@/components/layout/dashboard-shell";

export const metadata: Metadata = {
  title: "Compor | SIL",
  description: "Cole o link do produto, veja a prévia por canal e salve o rascunho do anúncio",
};

export default function ComposeRoutePage() {
  return (
    <DashboardShell title="Compor">
      <ComposePage />
    </DashboardShell>
  );
}
