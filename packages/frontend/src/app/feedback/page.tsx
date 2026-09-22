import { Metadata } from "next";

import { FeedbackList } from "@/components/feedback/feedback-list";
import { Header } from "@/components/Header/page";

export const metadata: Metadata = {
  title: "Feedback | FeedBack Pro",
  description: "Avaliações e comentários sobre os produtos",
};

export default function FeedbackPage() {
  return (
    <div className="min-h-screen bg-background">
      <Header />
      <main className="container mx-auto px-4 py-8">
        <FeedbackList />
      </main>
    </div>
  );
}
