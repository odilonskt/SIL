import { Suspense } from "react";

import { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { DashboardShell } from "@/components/layout/dashboard-shell";
import { ProductsList } from "@/components/products/products-list";
import { ProductsSkeleton } from "@/components/skeletons/page-skeletons";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("PageTitles");
  const tDesc = await getTranslations("PageDescriptions");
  return {
    title: `${t("products")} | SIL`,
    description: tDesc("products"),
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
