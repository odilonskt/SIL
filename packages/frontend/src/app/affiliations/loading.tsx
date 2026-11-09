import { getTranslations } from "next-intl/server";

import { AffiliationsSkeleton } from "@/components/skeletons/page-skeletons";
import { RouteLoading } from "@/components/skeletons/route-loading";

export default async function Loading() {
  const t = await getTranslations("Affiliations");

  return <RouteLoading title={t("title")} skeleton={AffiliationsSkeleton} />;
}
