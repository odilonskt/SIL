import type { PageSkeletonProps } from "@/components/skeletons/page-skeletons";
import { Skeleton, SkeletonRegion } from "@/components/ui/skeleton";

/** Lista de artes: texto de apoio, botões de formato e grade de cartões. */
export function CanvasListSkeleton({ label }: PageSkeletonProps) {
  return (
    <SkeletonRegion label={label}>
      <div aria-hidden="true" className="space-y-6">
        <Skeleton className="h-4 w-full max-w-2xl" />
        <div className="flex flex-wrap gap-2">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-9 w-40" />
          ))}
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-32 rounded-lg" />
          ))}
        </div>
      </div>
    </SkeletonRegion>
  );
}

/** Editor: prévia quadrada à esquerda e painel de campos à direita. */
export function CanvasEditorSkeleton({ label }: PageSkeletonProps) {
  return (
    <SkeletonRegion label={label}>
      <div aria-hidden="true" className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
        <Skeleton className="mx-auto aspect-square w-full max-w-md rounded-lg" />
        <div className="space-y-4">
          <Skeleton className="h-9 w-full" />
          <Skeleton className="h-9 w-40" />
          <Skeleton className="h-40 w-full rounded-lg" />
        </div>
      </div>
    </SkeletonRegion>
  );
}
