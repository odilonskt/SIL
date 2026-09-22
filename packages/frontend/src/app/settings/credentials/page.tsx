import { Metadata } from "next";

import { Header } from "@/components/Header/page";
import { CredentialsPage } from "@/components/settings/credentials-page";

export const metadata: Metadata = {
  title: "Credenciais | FeedBack Pro",
  description: "Gerencie suas chaves de API e IDs de afiliado",
};

export default function SettingsCredentialsPage() {
  return (
    <div className="min-h-screen bg-background">
      <Header />
      <main className="container mx-auto px-4 py-8">
        <CredentialsPage />
      </main>
    </div>
  );
}
