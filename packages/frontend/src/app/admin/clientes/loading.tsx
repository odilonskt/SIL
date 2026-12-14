import { BodyLoading } from "@/components/skeletons/body-loading";
import type { PageSkeletonProps } from "@/components/skeletons/page-skeletons";
import { Skeleton, SkeletonList, SkeletonRegion } from "@/components/ui/skeleton";

// Mesma estrutura da tela: título, grade de 6 cartões e a lista.
function CustomersSkeleton({ label }: PageSkeletonProps) {
  return (
    <SkeletonRegion label={label} className="space-y-8">
      <Skeleton className="h-16 w-64 max-w-full" />
      <div aria-hidden="true" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }, (_, i) => (
          <Skeleton key={i} className="h-28 w-full" />
        ))}
      </div>
      <SkeletonList count={5} />
    </SkeletonRegion>
  );
}

export default function Loading() {
  return <BodyLoading skeleton={CustomersSkeleton} />;
}
