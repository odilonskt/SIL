import { getTranslations } from "next-intl/server";

import { ProductsList } from "@/components/products/products-list";

export default async function AdminProductsPage() {
  const t = await getTranslations("PageTitles");
  return (
    <div className="space-y-6">
      <h2 className="text-2xl font-semibold tracking-tight">{t("products")}</h2>
      <ProductsList />
    </div>
  );
}
