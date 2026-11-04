import { Metadata } from "next";

import { FeedbackList } from "@/components/feedback/feedback-list";
import { DashboardShell } from "@/components/layout/dashboard-shell";

export const metadata: Metadata = {
  title: "Feedback | SIL",
  description: "Avaliações e comentários sobre os produtos",
};

export default function FeedbackPage() {
  return (
    <DashboardShell title="Feedback">
      <FeedbackList />
    </DashboardShell>
  );
}
