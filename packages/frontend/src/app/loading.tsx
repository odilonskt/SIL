import { getTranslations } from "next-intl/server";

import {
  SkeletonCard,
  SkeletonPageHeader,
  SkeletonRegion,
  SkeletonStatGrid,
} from "@/components/ui/skeleton";

/** Carregamento genérico (rotas sem `loading.tsx` próprio): cabeçalho, métricas e um cartão. */
export default async function Loading() {
  const t = await getTranslations("States");

  return (
    <SkeletonRegion label={t("loading")} className="mx-auto max-w-5xl px-gutter py-section">
      <SkeletonPageHeader />
      <SkeletonStatGrid count={3} className="mt-6" />
      <SkeletonCard className="mt-6" lines={4} />
    </SkeletonRegion>
  );
}
