import { getTranslations } from "next-intl/server";

import { AuthFormSkeleton } from "@/components/skeletons/page-skeletons";

export default async function Loading() {
  const t = await getTranslations("States");
  return <AuthFormSkeleton label={t("loading")} />;
}
