import { Metadata } from "next";

import { Header } from "@/components/Header/page";
import { ProfileForm } from "@/components/profile/profile-form";

export const metadata: Metadata = {
  title: "Meu Perfil | FeedBack Pro",
  description: "Gerencie suas informações pessoais",
};

export default function ProfilePage() {
  return (
    <div className="min-h-screen bg-background">
      <Header />
      <main className="container mx-auto px-4 py-8">
        <ProfileForm />
      </main>
    </div>
  );
}
