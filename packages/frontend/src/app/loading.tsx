import { getTranslations } from "next-intl/server";

import { Skeleton } from "@/components/ui/skeleton";

export default async function Loading() {
  const t = await getTranslations("States");

  return (
    <div
      role="status"
      aria-busy="true"
      className="mx-auto max-w-2xl space-y-4 px-gutter py-section"
    >
      <span className="sr-only">{t("loading")}</span>
      <Skeleton className="h-8 w-1/2" />
      <Skeleton className="h-4 w-full" />
      <Skeleton className="h-4 w-5/6" />
      <Skeleton className="h-40 w-full" />
    </div>
  );
}
