import { getTranslations } from "next-intl/server";

import { Skeleton, SkeletonRegion } from "@/components/ui/skeleton";

export default async function Loading() {
  const t = await getTranslations("States");

  return (
    <main className="flex min-h-dvh items-center bg-background px-gutter py-section">
      <SkeletonRegion
        label={t("loading")}
        className="mx-auto flex w-full max-w-110 flex-col items-center gap-4"
      >
        <Skeleton className="size-14" />
        <Skeleton className="h-5 w-24" />
        <Skeleton className="h-9 w-72 max-w-full" />
        <Skeleton className="h-12 w-64 max-w-full" />
        <Skeleton className="mt-2 h-10 w-50" />
        <Skeleton className="h-11 w-40" />
      </SkeletonRegion>
    </main>
  );
}
