import { RouteLoading } from "@/components/skeletons/route-loading";
import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <RouteLoading
      titleKey="billing"
      skeleton={() => (
        <div className="mx-auto max-w-xl">
          <Skeleton className="h-9 w-64 max-w-full" />
          <Skeleton className="mt-6 h-72 w-full rounded-card" />
        </div>
      )}
    />
  );
}
