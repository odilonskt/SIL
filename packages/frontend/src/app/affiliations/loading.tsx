import { getTranslations } from "next-intl/server";

import { RouteLoading } from "@/components/skeletons/route-loading";
import { AffiliationsSkeleton } from "@/components/skeletons/page-skeletons";

export default async function Loading() {
  const t = await getTranslations("Affiliations");

  return <RouteLoading title={t("title")} skeleton={AffiliationsSkeleton} />;
}
