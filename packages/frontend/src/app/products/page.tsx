import { Suspense } from "react";

import { Metadata } from "next";

import { DashboardShell } from "@/components/layout/dashboard-shell";
import { ProductsList } from "@/components/products/products-list";
import { Skeleton } from "@/components/ui/skeleton";

export const metadata: Metadata = {
  title: "Produtos | SIL",
  description: "Catálogo de produtos disponíveis para campanhas e links de afiliado",
};

export default function ProductsPage() {
  return (
    <DashboardShell title="Produtos">
      <Suspense fallback={<Skeleton className="h-64 rounded-2xl" />}>
        <ProductsList />
      </Suspense>
    </DashboardShell>
  );
}
