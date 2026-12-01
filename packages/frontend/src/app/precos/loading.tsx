import { getTranslations } from "next-intl/server";

import { PricingSkeleton } from "@/components/skeletons/page-skeletons";

export default async function Loading() {
  const t = await getTranslations("States");
  return <PricingSkeleton label={t("loading")} />;
}
