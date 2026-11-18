import { DashboardSkeleton } from "@/components/skeletons/page-skeletons";
import { RouteLoading } from "@/components/skeletons/route-loading";

export default function Loading() {
  return <RouteLoading titleKey="dashboard" skeleton={DashboardSkeleton} />;
}
