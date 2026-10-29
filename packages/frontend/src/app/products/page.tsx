import { Suspense } from "react";

import { Metadata } from "next";

import { DashboardShell } from "@/components/layout/dashboard-shell";
import { ProductsList } from "@/components/products/products-list";

export const metadata: Metadata = {
  title: "Produtos | FeedBack Pro",
  description: "Catálogo de produtos disponíveis para campanhas e links de afiliado",
};

export default function ProductsPage() {
  return (
    <DashboardShell title="Produtos">
      <Suspense fallback={<div className="h-64 animate-pulse rounded-2xl bg-muted" />}>
        <ProductsList />
      </Suspense>
    </DashboardShell>
  );
}
