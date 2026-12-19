import { BodyLoading } from "@/components/skeletons/body-loading";
import type { PageSkeletonProps } from "@/components/skeletons/page-skeletons";
import { Skeleton, SkeletonRegion } from "@/components/ui/skeleton";

// Mesma estrutura da tela: título, dois cartões (conta e plano) e a grade de uso.
function CustomerAnalysisSkeleton({ label }: PageSkeletonProps) {
  return (
    <SkeletonRegion label={label} className="space-y-6">
      <Skeleton className="h-16 w-64 max-w-full" />
      <div aria-hidden="true" className="grid gap-4 md:grid-cols-2">
        <Skeleton className="h-48 w-full" />
        <Skeleton className="h-48 w-full" />
      </div>
      <div aria-hidden="true" className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {Array.from({ length: 8 }, (_, i) => (
          <Skeleton key={i} className="h-24 w-full" />
        ))}
      </div>
    </SkeletonRegion>
  );
}

export default function Loading() {
  return <BodyLoading skeleton={CustomerAnalysisSkeleton} />;
}
