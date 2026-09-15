import { Header } from "@/components/Header/page";
import { BotsAdminPage } from "@/components/bots/bots-admin-page";
import { Metadata } from "next";

export const metadata: Metadata = {
  title: "Bots | FeedBack Pro",
  description: "Bots e conexões de canal cadastrados na plataforma, com log de publicações",
};

export default function BotsPage() {
  return (
    <div className="min-h-screen bg-background">
      <Header />
      <main className="container mx-auto px-4 py-8">
        <BotsAdminPage />
      </main>
    </div>
  );
}
