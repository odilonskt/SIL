"use client";

import { DocsPage } from "fumadocs-ui/layouts/docs/page";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";

import { LoadingScreen } from "@/components/layout/loading-screen";
import { Skeleton, SkeletonPageHeader, SkeletonRegion } from "@/components/ui/skeleton";

export default function Loading() {
  const t = useTranslations("States");
  // Só o índice tem esqueleto; artigos seguem com o carregamento genérico.
  if (usePathname() !== "/docs") {
    return <LoadingScreen className="[grid-area:main]" />;
  }

  return (
    <DocsPage full footer={{ enabled: false }}>
      <SkeletonRegion label={t("loading")} className="space-y-8">
        <SkeletonPageHeader />
        <Skeleton className="h-11 w-full" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-28 rounded-xl" />
          ))}
        </div>
      </SkeletonRegion>
    </DocsPage>
  );
}
