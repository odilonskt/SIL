import { Metadata } from "next";

import { Header } from "@/components/Header/page";
import { ChangePasswordForm } from "@/components/settings/change-password-form";

export const metadata: Metadata = {
  title: "Configurações | FeedBack Pro",
  description: "Gerencie as configurações da sua conta",
};

export default function SettingsPage() {
  return (
    <div className="min-h-screen bg-background">
      <Header />
      <main className="container mx-auto px-4 py-8">
        <ChangePasswordForm />
      </main>
    </div>
  );
}
