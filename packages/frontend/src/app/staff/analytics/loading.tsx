import { BodyLoading } from "@/components/skeletons/body-loading";
import { StaffAnalyticsSkeleton } from "@/components/skeletons/page-skeletons";

export default function Loading() {
  return <BodyLoading skeleton={StaffAnalyticsSkeleton} />;
}
