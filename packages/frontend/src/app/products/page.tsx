import { Header } from "@/components/Header/page";
import { ProductsList } from "@/components/products/products-list";
import { Metadata } from "next";

export const metadata: Metadata = {
  title: "Produtos | FeedBack Pro",
  description: "Catálogo de produtos disponíveis para campanhas e links de afiliado",
};

export default function ProductsPage() {
  return (
    <div className="min-h-screen bg-background">
      <Header />
      <main className="container mx-auto px-4 py-8">
        <ProductsList />
      </main>
    </div>
  );
}
