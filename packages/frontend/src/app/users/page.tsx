import { Metadata } from "next";

import { Header } from "@/components/Header/page";
import { UsersList } from "@/components/users/users-list";

export const metadata: Metadata = {
  title: "Usuários | FeedBack Pro",
  description: "Gerencie contas, papéis e acesso à plataforma",
};

export default function UsersPage() {
  return (
    <div className="min-h-screen bg-background">
      <Header />
      <main className="container mx-auto px-4 py-8">
        <UsersList />
      </main>
    </div>
  );
}
