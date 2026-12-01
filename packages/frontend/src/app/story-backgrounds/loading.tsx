import { getTranslations } from "next-intl/server";

import { PendingSkeleton } from "@/components/skeletons/page-skeletons";
import { RouteLoading } from "@/components/skeletons/route-loading";

export default async function Loading() {
  const t = await getTranslations("Pending");

  return <RouteLoading title={t("storyBackgrounds.title")} skeleton={PendingSkeleton} />;
}
