import { Suspense } from "react";

import { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { DashboardShell } from "@/components/layout/dashboard-shell";
import { ProductsList } from "@/components/products/products-list";
import { ProductsSkeleton } from "@/components/skeletons/page-skeletons";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("PageTitles");
  return {
    title: `${t("products")} | SIL`,
    description: "Catálogo de produtos disponíveis para campanhas e links de afiliado",
  };
}

export default async function ProductsPage() {
  const t = await getTranslations("PageTitles");
  return (
    <DashboardShell title={t("products")}>
      <Suspense fallback={<ProductsSkeleton />}>
        <ProductsList />
      </Suspense>
    </DashboardShell>
  );
}
