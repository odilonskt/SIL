import { getTranslations } from "next-intl/server";

import { ContentPageSkeleton } from "@/components/skeletons/page-skeletons";

export default async function Loading() {
  const t = await getTranslations("States");
  return <ContentPageSkeleton label={t("loading")} cards />;
}
