import { Suspense } from "react";

import { Metadata } from "next";

import { DashboardShell } from "@/components/layout/dashboard-shell";
import { ProductsList } from "@/components/products/products-list";
import { ProductsSkeleton } from "@/components/skeletons/page-skeletons";

export const metadata: Metadata = {
  title: "Produtos | SIL",
  description: "Catálogo de produtos disponíveis para campanhas e links de afiliado",
};

export default function ProductsPage() {
  return (
    <DashboardShell title="Produtos">
      <Suspense fallback={<ProductsSkeleton />}>
        <ProductsList />
      </Suspense>
    </DashboardShell>
  );
}
