import { useTranslations } from "next-intl";

import { Skeleton } from "@/components/ui/skeleton";

/** Esqueleto de rota com alturas fixas (título, cartões, tabela) para não haver salto de layout. */
export function LoadingSkeleton() {
  const t = useTranslations("Loading");

  return (
    <div className="space-y-6">
      <span role="status" className="sr-only">
        {t("label")}
      </span>
      <Skeleton className="h-8 w-48" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Skeleton className="h-28" />
        <Skeleton className="h-28" />
        <Skeleton className="h-28" />
      </div>
      <Skeleton className="h-64" />
    </div>
  );
}
