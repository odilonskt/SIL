import { Header } from "@/components/Header/page";
import { ChangePasswordForm } from "@/components/settings/change-password-form";
import { Metadata } from "next";

export const metadata: Metadata = {
  title: "Configurações | FeedBack Pro",
  description: "Gerencie as configurações da sua conta",
};

export default function SettingsPage() {
  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900">
      <Header />
      <main className="container mx-auto px-4 py-8">
        <ChangePasswordForm />
      </main>
    </div>
  );
}
